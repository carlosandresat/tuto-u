import { beforeEach, describe, expect, it, vi } from "vitest";
import { joinOpenSession, publishOpenSession } from "@/actions/open-sessions";
import { getTutorRatingSummaries } from "@/data/ratings";
import {
  DELETED_TOPIC,
  REPORT_CONTACT_RETENTION_DAYS,
  eraseAccount,
} from "@/lib/account-deletion";
import { db } from "@/lib/db";
import { sendOpenSessionCanceledEmails } from "@/lib/open-session-mail";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, holdTutorLock, resetDatabase, signInAs, waitForWaiters } from "./helpers";

vi.mock("@/lib/open-session-mail", () => ({
  sendOpenSessionJoinedEmail: vi.fn(async () => ({ ok: true })),
  sendOpenSessionCanceledEmails: vi.fn(async () => ({ ok: true })),
}));

const { tutor, mentor, student, otherStudent } = FICTIONAL_USERS;
const courseId = FICTIONAL_COURSES.regular.id;
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

const createOpenSession = (overrides = {}) =>
  db.openSession.create({
    data: {
      tutorId: tutor.id,
      courseId,
      startsAt: daysAgo(2),
      duration: 60,
      price: 2,
      capacity: 5,
      topic: "Repaso",
      online: true,
      place: "Sala 3",
      meetingUrl: "https://meet.example/x",
      ...overrides,
    },
  });

const join = (openSessionId: number, studentId: string, overrides = {}) =>
  db.openSessionParticipant.create({ data: { openSessionId, studentId, ...overrides } });

const createIndividual = (overrides = {}) =>
  db.individualSession.create({
    data: {
      studentId: student.id,
      tutorId: tutor.id,
      courseId,
      sessionDateTime: daysAgo(2),
      duration: 60,
      price: 5,
      online: false,
      topic: "Repaso",
      status: "accepted",
      ...overrides,
    },
  });

const findOpen = (id: number) => db.openSession.findUniqueOrThrow({ where: { id } });
const findParticipant = (id: number) =>
  db.openSessionParticipant.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
});

describe("un tutor con tutorías abiertas elimina su cuenta", () => {
  it("debería cancelar las futuras y avisar solo a quienes siguen inscritos", async () => {
    const startsAt = bookableStart();
    const withPeople = await createOpenSession({ startsAt });
    await join(withPeople.id, student.id);
    await join(withPeople.id, otherStudent.id, { status: "left", leftAt: new Date() });
    const empty = await createOpenSession({ startsAt: bookableStart(14) });
    const ofMentor = await createOpenSession({ tutorId: mentor.id, startsAt });

    await eraseAccount(tutor.id);

    for (const { id } of [withPeople, empty]) {
      expect(await findOpen(id)).toMatchObject({
        status: "canceled",
        canceledAt: expect.any(Date),
        cancelReason: null,
        topic: DELETED_TOPIC,
      });
    }
    expect((await findOpen(ofMentor.id)).status).toBe("published");
    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledExactlyOnceWith(
      [{ email: student.email, name: "Estudiante Uno Ficticio" }],
      expect.objectContaining({ id: withPeople.id, tutorName: "Tutor Ficticio", reason: null })
    );
  });

  it("debería vaciar los textos de las pasadas y conservar las notas", async () => {
    const past = await createOpenSession();
    const participant = await join(past.id, student.id, {
      studentRating: 4,
      studentComment: "del estudiante",
      tutorRating: 3,
      tutorComment: "del tutor",
    });
    const canceled = await createOpenSession({ status: "canceled", cancelReason: "me enfermé" });

    await eraseAccount(tutor.id);

    expect(await findOpen(past.id)).toMatchObject({
      status: "published",
      topic: DELETED_TOPIC,
      place: null,
      meetingUrl: null,
    });
    const kept = await findParticipant(participant.id);
    expect(kept).toMatchObject({ studentComment: "del estudiante", tutorComment: null });
    expect([Number(kept.studentRating), Number(kept.tutorRating)]).toEqual([4, 3]);
    expect((await findOpen(canceled.id)).cancelReason).toBeNull();
    expect(sendOpenSessionCanceledEmails).not.toHaveBeenCalled();
  });

  it("debería conservar tema, lugar y enlace si alguna inscripción tiene un reporte", async () => {
    const past = await createOpenSession();
    await join(past.id, otherStudent.id);
    const reported = await join(past.id, student.id, { tutorComment: "del tutor" });
    await db.sessionReport.create({
      data: { openParticipantId: reported.id, reporterId: student.id, description: "Prueba" },
    });

    await eraseAccount(tutor.id);

    expect(await findOpen(past.id)).toMatchObject({
      topic: "Repaso",
      place: "Sala 3",
      meetingUrl: "https://meet.example/x",
    });
    expect((await findParticipant(reported.id)).tutorComment).toBeNull();
  });
});

describe("un estudiante inscrito elimina su cuenta", () => {
  it("debería salir de las futuras, borrar sus comentarios y no tocar lo del tutor", async () => {
    const future = await createOpenSession({ startsAt: bookableStart() });
    const upcoming = await join(future.id, student.id);
    const other = await join(future.id, otherStudent.id);
    const past = await createOpenSession();
    const attended = await join(past.id, student.id, {
      studentRating: 4,
      studentComment: "del estudiante",
      tutorComment: "del tutor",
    });
    await db.openSessionDismissal.create({
      data: { userId: student.id, openSessionId: past.id },
    });

    await eraseAccount(student.id);

    expect(await findParticipant(upcoming.id)).toMatchObject({
      status: "left",
      leftAt: expect.any(Date),
    });
    expect((await findParticipant(other.id)).status).toBe("joined");
    expect(await findOpen(future.id)).toMatchObject({ status: "published", topic: "Repaso" });
    const kept = await findParticipant(attended.id);
    expect(kept).toMatchObject({
      status: "joined",
      studentComment: null,
      tutorComment: "del tutor",
    });
    expect(Number(kept.studentRating)).toBe(4);
    expect((await findOpen(past.id)).place).toBe("Sala 3");
    expect(await db.openSessionDismissal.count()).toBe(0);
    expect(sendOpenSessionCanceledEmails).not.toHaveBeenCalled();
  });
});

describe("textos de las individuales", () => {
  it.each([["estudiante", student.id], ["tutor", tutor.id]])(
    "debería borrar el motivo de cancelación si elimina su cuenta el %s",
    async (_, userId) => {
      const { id } = await createIndividual({ status: "canceled", cancelReason: "me enfermé" });

      await eraseAccount(userId);

      expect((await db.individualSession.findUniqueOrThrow({ where: { id } })).cancelReason).toBe(
        null
      );
    }
  );

  const AUTOMATIC = "REPORTED SESSION";

  it("debería conservar la marca del 0 automático, para que un reporte infundado lo anule", async () => {
    const { id } = await createIndividual({ studentRating: 0, studentComment: AUTOMATIC });
    const report = await db.sessionReport.create({
      data: { sessionId: id, reporterId: student.id, description: "Prueba" },
    });

    await eraseAccount(student.id);

    // La misma escritura con la que `closeReport` anula el 0 de un reporte infundado.
    await db.sessionReport.update({ where: { id: report.id }, data: { status: "dismissed" } });
    await db.individualSession.updateMany({
      where: { id, studentId: student.id, studentRating: 0, studentComment: AUTOMATIC },
      data: { studentRating: null, studentComment: null },
    });
    signInAs(tutor);
    expect((await getTutorRatingSummaries([tutor.id])).has(tutor.id)).toBe(false);
  });

  it.each([
    ["un 0 con otro comentario", 0, "Pésima tutoría"],
    ["ese texto con otra nota", 3, AUTOMATIC],
    ["un comentario sin nota", null, "Hola"],
  ])("debería borrar %s, en los dos papeles", async (_, rating, comment) => {
    const asStudent = await createIndividual({ studentRating: rating, studentComment: comment });
    const asTutor = await createIndividual({
      studentId: tutor.id,
      tutorId: student.id,
      tutorRating: rating,
      tutorComment: comment,
    });

    await eraseAccount(student.id);

    const rows = await db.individualSession.findMany({
      where: { id: { in: [asStudent.id, asTutor.id] } },
      select: { studentComment: true, tutorComment: true },
    });
    expect(rows).toEqual(Array(2).fill({ studentComment: null, tutorComment: null }));
  });
});

describe("contacto conservado por un reporte", () => {
  const reportOn = async (reporterId: string, createdAt: Date, status = "open") => {
    const { id } = await createOpenSession();
    const participant = await join(id, student.id);
    await db.sessionReport.create({
      data: {
        openParticipantId: participant.id,
        reporterId,
        description: "Prueba",
        createdAt,
        status,
      },
    });
  };
  const contacts = () => db.deletedAccountContact.findMany({ select: { userId: true } });

  it.each([
    ["el tutor reportado", tutor.id, student.id, "open"],
    ["el estudiante que reportó", student.id, student.id, "open"],
    ["el estudiante reportado", student.id, tutor.id, "open"],
    ["el tutor, con el reporte ya cerrado", tutor.id, student.id, "resolved"],
  ])("debería guardarlo si elimina su cuenta %s", async (_, erasedId, reporterId, status) => {
    await reportOn(reporterId, daysAgo(REPORT_CONTACT_RETENTION_DAYS - 1), status);
    await eraseAccount(erasedId);
    expect(await contacts()).toEqual([{ userId: erasedId }]);
  });

  it("NO debería guardarlo si el reporte es antiguo o de otro inscrito", async () => {
    await reportOn(student.id, daysAgo(REPORT_CONTACT_RETENTION_DAYS + 1));
    await eraseAccount(tutor.id);
    expect(await contacts()).toEqual([]);

    const { id } = await createOpenSession({ tutorId: mentor.id });
    const reported = await join(id, student.id);
    await join(id, otherStudent.id);
    await db.sessionReport.create({
      data: { openParticipantId: reported.id, reporterId: mentor.id, description: "Prueba" },
    });
    await eraseAccount(otherStudent.id);
    expect(await contacts()).toEqual([]);
  });
});

describe("una suspensión vigente", () => {
  it("debería impedir la eliminación y dejar todo como estaba", async () => {
    const open = await createOpenSession({ startsAt: bookableStart() });
    await db.user.update({
      where: { id: tutor.id },
      data: { suspendedAt: new Date(), suspensionReason: "Motivo de prueba" },
    });

    await expect(eraseAccount(tutor.id)).rejects.toThrow("suspended");

    expect(await db.user.findUniqueOrThrow({ where: { id: tutor.id } })).toMatchObject({
      email: tutor.email,
      deletedAt: null,
      suspensionReason: "Motivo de prueba",
    });
    expect((await findOpen(open.id)).status).toBe("published");
  });
});

describe("eliminar la cuenta a la vez que otra acción", () => {
  /**
   * Suelta juntas dos acciones que esperan: `first` se encola antes. `lockedId` es el
   * dueño de la agenda que las dos piden.
   */
  async function inOrder<A, B>(
    lockedId: string,
    first: () => Promise<A>,
    second: () => Promise<B>
  ): Promise<[A, B]> {
    const lock = await holdTutorLock(lockedId);
    const pending: Promise<unknown>[] = [lock.done];
    try {
      const a = first();
      pending.push(a);
      await waitForWaiters(1);
      const b = second();
      pending.push(b);
      await waitForWaiters(2);
      lock.release();
      return await Promise.all([a, b]);
    } finally {
      lock.release();
      await Promise.allSettled(pending);
    }
  }

  const joinAs = (id: number) => () => {
    signInAs(student);
    return joinOpenSession(id);
  };
  const publish = () => {
    signInAs(tutor);
    return publishOpenSession({
      courseId,
      startsAt: bookableStart().toISOString(),
      duration: 60,
      price: 2,
      capacity: 5,
      topic: "Repaso",
      online: false,
      place: "Biblioteca",
    });
  };

  it("debería avisar a quien se unió justo antes", async () => {
    const { id } = await createOpenSession({ startsAt: bookableStart() });

    const [joined] = await inOrder(tutor.id, joinAs(id), () => eraseAccount(tutor.id));

    expect(joined).toHaveProperty("success");
    expect((await findOpen(id)).status).toBe("canceled");
    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ email: student.email })],
      expect.objectContaining({ id })
    );
  });

  it("NO debería inscribir a nadie después", async () => {
    const { id } = await createOpenSession({ startsAt: bookableStart() });

    const [, joined] = await inOrder(tutor.id, () => eraseAccount(tutor.id), joinAs(id));

    expect(joined).toHaveProperty("error");
    expect(await db.openSessionParticipant.count()).toBe(0);
  });

  it("debería cancelar lo que el tutor publicó justo antes", async () => {
    const [published] = await inOrder(tutor.id, publish, () => eraseAccount(tutor.id));

    expect(published).toHaveProperty("success");
    expect(await db.openSession.findMany({ select: { status: true } })).toEqual([
      { status: "canceled" },
    ]);
  });

  it("NO debería dejar publicar después", async () => {
    const [, published] = await inOrder(tutor.id, () => eraseAccount(tutor.id), publish);

    expect(published).toHaveProperty("error");
    expect(await db.openSession.count()).toBe(0);
  });

  it("debería sacar al estudiante que elimina su cuenta mientras se une", async () => {
    const { id } = await createOpenSession({ startsAt: bookableStart() });

    // La unión espera la agenda del tutor y ya tiene el candado del estudiante, que es
    // por el que espera la eliminación.
    const [joined] = await inOrder(tutor.id, joinAs(id), () => eraseAccount(student.id));

    expect(joined).toHaveProperty("success");
    expect(await db.openSessionParticipant.findMany({ select: { status: true } })).toEqual([
      { status: "left" },
    ]);
  });
});
