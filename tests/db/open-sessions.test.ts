import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelOpenSession,
  joinOpenSession,
  leaveOpenSession,
  publishOpenSession,
} from "@/actions/open-sessions";
import { db } from "@/lib/db";
import { sendOpenSessionCanceledEmails, sendOpenSessionJoinedEmail } from "@/lib/open-session-mail";
import { JOIN_LIMIT } from "@/lib/open-session-rules";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

vi.mock("@/lib/open-session-mail", () => ({
  sendOpenSessionJoinedEmail: vi.fn(async () => ({ ok: true })),
  sendOpenSessionCanceledEmails: vi.fn(async () => ({ ok: true })),
}));

const { tutor, mentor, student, otherStudent, admin } = FICTIONAL_USERS;
const { regular, leveling } = FICTIONAL_COURSES;
const HOUR = 60 * 60_000;
const OVERLAP_ERROR = "Ya tienes otra tutoría que se cruza con ese horario.";

const publish = (overrides = {}) =>
  publishOpenSession({
    courseId: regular.id,
    startsAt: bookableStart(10).toISOString(),
    duration: 60,
    price: 2.5,
    capacity: 5,
    topic: "Tema de prueba",
    online: false,
    place: "Biblioteca",
    ...overrides,
  } as Parameters<typeof publishOpenSession>[0]);

const createOpenSession = (overrides = {}) =>
  db.openSession.create({
    data: {
      tutorId: tutor.id,
      courseId: regular.id,
      startsAt: bookableStart(10),
      duration: 60,
      price: 2,
      capacity: 5,
      topic: "Tema de prueba",
      online: false,
      place: "Biblioteca",
      ...overrides,
    },
  });

const createIndividual = (overrides = {}) =>
  db.individualSession.create({
    data: {
      studentId: student.id,
      tutorId: tutor.id,
      courseId: regular.id,
      sessionDateTime: bookableStart(10),
      duration: 60,
      price: 5,
      online: false,
      topic: "Tema de prueba",
      status: "accepted",
      ...overrides,
    },
  });

const suspend = (user: { id: string }) =>
  db.user.update({ where: { id: user.id }, data: { suspendedAt: new Date() } });

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
});

describe("publicar", () => {
  beforeEach(() => signInAs(tutor));

  it("debería guardar la sesión a nombre de quien publica, aunque mande otro tutor", async () => {
    expect(await publish({ tutorId: mentor.id })).toHaveProperty("success");
    const row = await db.openSession.findFirstOrThrow();
    expect(row).toMatchObject({ tutorId: tutor.id, status: "published", place: "Biblioteca" });
    expect(Number(row.price)).toBe(2.5);
  });

  it("debería aceptar una hora fuera del horario semanal", async () => {
    await db.tutorAvailability.deleteMany({ where: { tutorId: tutor.id } });
    expect(await publish()).toHaveProperty("success");
  });

  it("debería rechazar una materia que no da", async () => {
    signInAs(student);
    expect(await publish()).toEqual({
      error: "Solo puedes publicar tutorías de las materias que das.",
    });
    expect(await db.openSession.count()).toBe(0);
  });

  it("debería rechazar a un tutor suspendido", async () => {
    await suspend(tutor);
    expect(await publish()).toHaveProperty("error");
    expect(await db.openSession.count()).toBe(0);
  });

  it("debería respetar la modalidad del perfil", async () => {
    await db.user.update({ where: { id: tutor.id }, data: { sessionModality: "ONLINE" } });
    expect(await publish()).toHaveProperty("error");
    expect(await publish({ online: true, meetingUrl: "https://meet.example/a" })).toHaveProperty(
      "success"
    );
  });

  it("debería cobrar $0 solo a un mentor en nivelación, diga lo que diga el cliente", async () => {
    signInAs(mentor);
    await publish({ courseId: leveling.id });
    await publish({ startsAt: bookableStart(12).toISOString() });
    signInAs(tutor);
    await publish({ courseId: leveling.id });

    const rows = await db.openSession.findMany({ orderBy: { id: "asc" } });
    expect(rows.map((row) => Number(row.price))).toEqual([0, 2.5, 2.5]);
  });

  it.each([
    ["una individual que da", () => createIndividual()],
    ["una individual que recibe", () => createIndividual({ studentId: tutor.id, tutorId: mentor.id })],
    ["otra abierta suya", () => createOpenSession()],
    [
      "una abierta a la que se unió",
      () =>
        createOpenSession({
          tutorId: mentor.id,
          participants: { create: { studentId: tutor.id } },
        }),
    ],
  ])("no debería cruzarse con %s", async (_caso, create) => {
    await create();
    expect(await publish()).toEqual({ error: OVERLAP_ERROR });
    expect(await publish({ startsAt: bookableStart(11).toISOString() })).toHaveProperty("success");
  });

  it("debería avisar de las solicitudes que se cruzan, sin rechazarlas", async () => {
    await createIndividual({ status: "requested" });
    await createIndividual({ status: "requested", studentId: otherStudent.id });
    await createIndividual({ status: "requested", sessionDateTime: bookableStart(11) });

    expect(await publish()).toEqual({
      success: expect.stringContaining("2 solicitudes individuales"),
    });
    expect(await db.individualSession.count({ where: { status: "requested" } })).toBe(3);
  });
});

describe("unirse", () => {
  beforeEach(() => signInAs(student));

  it.each([
    ["cancelada", { status: "canceled" }],
    ["a 2 h del inicio", { startsAt: new Date(Date.now() + 2 * HOUR) }],
    ["que ya empezó", { startsAt: new Date(Date.now() - HOUR) }],
    ["propia", { tutorId: student.id }],
  ])("debería rechazar una sesión %s", async (_caso, overrides) => {
    const { id } = await createOpenSession(overrides);
    expect(await joinOpenSession(id)).toHaveProperty("error");
    expect(await db.openSessionParticipant.count()).toBe(0);
  });

  it("debería rechazar la de un tutor suspendido y a una persona suspendida", async () => {
    const { id } = await createOpenSession();
    await suspend(tutor);
    expect(await joinOpenSession(id)).toHaveProperty("error");
    await db.user.update({ where: { id: tutor.id }, data: { suspendedAt: null } });
    await suspend(student);
    expect(await joinOpenSession(id)).toHaveProperty("error");
    expect(await db.openSessionParticipant.count()).toBe(0);
  });

  it.each([
    ["una individual como estudiante", () => createIndividual({ tutorId: mentor.id })],
    [
      "una individual como tutor",
      () => createIndividual({ studentId: otherStudent.id, tutorId: student.id }),
    ],
    ["una abierta que publica", () => createOpenSession({ tutorId: student.id })],
    [
      "otra abierta a la que se unió",
      () =>
        createOpenSession({
          tutorId: mentor.id,
          startsAt: bookableStart(9),
          duration: 90,
          participants: { create: { studentId: student.id } },
        }),
    ],
  ])("no debería cruzarse con %s", async (_caso, create) => {
    await create();
    const { id } = await createOpenSession();
    expect(await joinOpenSession(id)).toEqual({ error: OVERLAP_ERROR });
  });

  it("no debería contar como cruce lo que dejó o se canceló", async () => {
    await createOpenSession({
      tutorId: mentor.id,
      participants: { create: { studentId: student.id, status: "left" } },
    });
    await createOpenSession({
      tutorId: admin.id,
      status: "canceled",
      participants: { create: { studentId: student.id } },
    });
    await createIndividual({ status: "requested" });
    const { id } = await createOpenSession();
    expect(await joinOpenSession(id)).toHaveProperty("success");
  });

  it("debería reutilizar la fila al volver, sin otro correo el mismo día", async () => {
    const { id } = await createOpenSession();
    await joinOpenSession(id);
    expect(await leaveOpenSession(id)).toHaveProperty("success");
    expect(await joinOpenSession(id)).toHaveProperty("success");

    expect(await db.openSessionParticipant.findMany()).toEqual([
      expect.objectContaining({ studentId: student.id, status: "joined", leftAt: null }),
    ]);
    expect(sendOpenSessionJoinedEmail).toHaveBeenCalledTimes(1);
  });

  it("no debería recuperar uniones del día al salir", async () => {
    const joinedAt = new Date(Date.now() - HOUR);
    for (let i = 0; i < JOIN_LIMIT; i++) {
      await createOpenSession({
        startsAt: new Date(Date.now() - (i + 1) * 24 * HOUR),
        participants: { create: { studentId: student.id, status: "left", joinedAt } },
      });
    }
    const { id } = await createOpenSession();
    expect(await joinOpenSession(id)).toHaveProperty("error");

    // Una de ellas deja de contar a las 24 h.
    await db.openSessionParticipant.update({
      where: { openSessionId_studentId: { openSessionId: 1, studentId: student.id } },
      data: { joinedAt: new Date(Date.now() - 25 * HOUR) },
    });
    expect(await joinOpenSession(id)).toHaveProperty("success");
  });

  it("debería conservar la inscripción si falla el correo", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(sendOpenSessionJoinedEmail).mockRejectedValueOnce(new Error("sin red"));
    const { id } = await createOpenSession();
    expect(await joinOpenSession(id)).toHaveProperty("success");
    expect(await db.openSessionParticipant.count({ where: { status: "joined" } })).toBe(1);
  });
});

describe("salir y cancelar", () => {
  const withStudent = { participants: { create: { studentId: student.id } } };
  const statusOf = async (id: number) =>
    (await db.openSession.findUniqueOrThrow({ where: { id } })).status;

  it("debería dejar salir con la inscripción cerrada, pero no después del inicio", async () => {
    signInAs(student);
    const soon = await createOpenSession({ startsAt: new Date(Date.now() + HOUR), ...withStudent });
    const started = await createOpenSession({
      startsAt: new Date(Date.now() - 60_000),
      ...withStudent,
    });
    expect(await leaveOpenSession(soon.id)).toHaveProperty("success");
    expect(await leaveOpenSession(started.id)).toHaveProperty("error");
  });

  it("no debería sacar a otra persona", async () => {
    const { id } = await createOpenSession(withStudent);
    signInAs(otherStudent);
    expect(await leaveOpenSession(id)).toHaveProperty("error");
    expect(await db.openSessionParticipant.count({ where: { status: "joined" } })).toBe(1);
  });

  it("debería cancelar solo el tutor y solo antes del inicio", async () => {
    const { id } = await createOpenSession(withStudent);
    const started = await createOpenSession({ startsAt: new Date(Date.now() - 60_000) });

    signInAs(mentor);
    expect(await cancelOpenSession(id)).toHaveProperty("error");
    signInAs(student);
    expect(await cancelOpenSession(id)).toHaveProperty("error");
    signInAs(tutor);
    expect(await cancelOpenSession(started.id)).toHaveProperty("error");
    expect(await statusOf(id)).toBe("published");
    expect(sendOpenSessionCanceledEmails).not.toHaveBeenCalled();
  });

  it("debería avisar una sola vez, con el motivo y solo a quienes siguen inscritos", async () => {
    const { id } = await createOpenSession({
      participants: {
        create: [{ studentId: student.id }, { studentId: otherStudent.id, status: "left" }],
      },
    });
    signInAs(tutor);
    expect(await cancelOpenSession(id, "  Estoy enfermo ")).toHaveProperty("success");
    expect(await cancelOpenSession(id)).toHaveProperty("error");

    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledTimes(1);
    const [people, details] = vi.mocked(sendOpenSessionCanceledEmails).mock.calls[0];
    expect(people).toEqual([{ email: student.email, name: "Estudiante Uno Ficticio" }]);
    expect(details.reason).toBe("Estoy enfermo");
    expect(await statusOf(id)).toBe("canceled");
  });
});
