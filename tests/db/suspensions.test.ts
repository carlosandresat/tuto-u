import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { cancelOpenSession } from "@/actions/open-sessions";
import {
  cancelSuspendedTutorSession,
  liftSuspension,
  suspendAccount,
} from "@/actions/suspensions";
import { getSuspendedAccounts, searchAccounts } from "@/data/admin-users";
import { db } from "@/lib/db";
import { sendOpenSessionCanceledEmails } from "@/lib/open-session-mail";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, holdTutorLock, resetDatabase, signInAs, waitForWaiters } from "./helpers";

vi.mock("@/lib/open-session-mail", () => ({
  sendOpenSessionJoinedEmail: vi.fn(async () => ({ ok: true })),
  sendOpenSessionCanceledEmails: vi.fn(async () => ({ ok: true })),
}));

const { admin, tutor, mentor, student, otherStudent } = FICTIONAL_USERS;
const courseId = FICTIONAL_COURSES.regular.id;

const suspend = (userId = tutor.id) => {
  signInAs(admin);
  return suspendAccount({ userId, reason: "Motivo de prueba", until: "" });
};

const request = () => {
  signInAs(student);
  return requestIndividualSession({
    studentId: student.id,
    tutorId: tutor.id,
    courseId,
    sessionDateTime: bookableStart().toISOString(),
    duration: 60,
    price: 5,
    place: "Biblioteca",
    online: false,
    topic: "Tema de prueba",
  });
};

const NOT_OFFERED = { error_message: "Este tutor no ofrece tutorías para el curso elegido" };

/** Pone a `first` y luego a `second` en la fila del candado del tutor, y los suelta. */
async function inOrder<A, B>(first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const lock = await holdTutorLock(tutor.id);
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

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
});

describe("una solicitud mientras se suspende al tutor", () => {
  it("debería rechazarla, sin revelar por qué, si la suspensión va primero", async () => {
    const [suspended, requested] = await inOrder(suspend, request);

    expect(suspended).toHaveProperty("success");
    expect(requested).toEqual(NOT_OFFERED);
    expect(await db.individualSession.count()).toBe(0);
  });

  it("debería conservarla si la solicitud va primero", async () => {
    const [requested, suspended] = await inOrder(request, suspend);

    expect(requested).toBeUndefined();
    expect(suspended).toHaveProperty("success");
    expect(await db.individualSession.findMany({ select: { status: true } })).toEqual([
      { status: "requested" },
    ]);
  });
});

describe("suspender y levantar", () => {
  const offeredTutors = async () => {
    signInAs(student);
    return (await getCourseSlots(courseId)).tutors.map(({ id }) => id).sort();
  };

  it("debería ocultar al tutor de los horarios, conservar sus aceptadas y devolverlo al levantarla", async () => {
    await db.individualSession.create({
      data: {
        studentId: student.id,
        tutorId: tutor.id,
        courseId,
        sessionDateTime: bookableStart(),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "accepted",
      },
    });

    expect(await suspend()).toHaveProperty("success");
    expect(await offeredTutors()).toEqual([mentor.id]);
    expect(await db.individualSession.findFirst({ select: { status: true } })).toEqual({
      status: "accepted",
    });

    signInAs(admin);
    expect(await liftSuspension({ userId: tutor.id })).toHaveProperty("success");
    expect(await liftSuspension({ userId: tutor.id })).toHaveProperty("error");
    expect(await offeredTutors()).toEqual([mentor.id, tutor.id].sort());
  });

  it("debería volver a ofrecer al tutor cuando vence, sin que nadie la levante", async () => {
    await suspend();
    await db.user.update({
      where: { id: tutor.id },
      data: { suspendedUntil: new Date(Date.now() - 1_000) },
    });

    expect(await offeredTutors()).toContain(tutor.id);
    signInAs(admin);
    expect(await getSuspendedAccounts()).toEqual([]);
  });

  it("debería aceptar solo una de dos suspensiones simultáneas", async () => {
    const results = await inOrder(suspend, suspend);

    expect(results.filter((result) => "success" in result)).toHaveLength(1);
  });
});

describe("búsqueda de cuentas", () => {
  const search = async (query: string) => (await searchAccounts(query)).accounts.map(({ id }) => id);

  beforeEach(async () => {
    signInAs(admin);
    await db.user.update({
      where: { id: student.id },
      data: { firstname: "José", lastname: "Muñoz", email: "jose.munoz@yachaytech.edu.ec" },
    });
  });

  it.each([
    ["el correo", "JOSE.MUNOZ@yachaytech.edu.ec"],
    ["el nombre con tildes", "josé muñoz"],
    ["el nombre sin tildes", "munoz  jose"],
    ["una parte", "muñ"],
  ])("debería encontrar por %s", async (_caso, query) => {
    expect(await search(query)).toEqual([student.id]);
  });

  it("debería exigir todas las palabras y omitir cuentas eliminadas", async () => {
    expect(await search("jose dos")).toEqual([]);
    expect(await search("ficticio dos")).toEqual([otherStudent.id]);

    await db.user.update({ where: { id: otherStudent.id }, data: { deletedAt: new Date() } });
    expect(await search("ficticio dos")).toEqual([]);
  });

  it("debería listar las suspendidas con su motivo", async () => {
    await suspend(otherStudent.id);

    expect(await getSuspendedAccounts()).toMatchObject([
      { id: otherStudent.id, suspension: { reason: "Motivo de prueba", until: null } },
    ]);
  });
});

describe("tutorías abiertas de un tutor suspendido", () => {
  const createOpenSession = (overrides = {}) =>
    db.openSession.create({
      data: {
        tutorId: tutor.id,
        courseId,
        startsAt: bookableStart(),
        duration: 60,
        price: 2,
        capacity: 5,
        topic: "Tema de prueba",
        online: false,
        place: "Biblioteca",
        participants: {
          create: [{ studentId: student.id }, { studentId: otherStudent.id, status: "left" }],
        },
        ...overrides,
      },
    });
  const statusOf = async (id: number) =>
    (await db.openSession.findUniqueOrThrow({ where: { id } })).status;
  const past = () => new Date(Date.now() - 60_000);

  it("debería mostrarle al admin solo las que aún puede cancelar", async () => {
    const { id } = await createOpenSession();
    await createOpenSession({ startsAt: past() });
    await createOpenSession({ startsAt: bookableStart(12), status: "canceled" });

    signInAs(admin);
    const search = async () => (await searchAccounts(tutor.email)).accounts[0].openSessions;
    expect(await search()).toEqual([]);

    await suspend();
    const expected = [
      {
        id,
        courseName: FICTIONAL_COURSES.regular.name,
        startsAt: bookableStart(),
        attendeeCount: 1,
      },
    ];
    expect(await search()).toEqual(expected);
    expect((await getSuspendedAccounts())[0].openSessions).toEqual(expected);
  });

  it("debería cancelarla y avisar una sola vez a quienes siguen inscritos", async () => {
    const { id } = await createOpenSession();
    await suspend();

    expect(await cancelSuspendedTutorSession(id, "  No habrá tutoría ")).toEqual({
      success: "Avisamos por correo a los inscritos.",
    });
    expect(await cancelSuspendedTutorSession(id)).toHaveProperty("error");

    expect(await statusOf(id)).toBe("canceled");
    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledTimes(1);
    const [people, details] = vi.mocked(sendOpenSessionCanceledEmails).mock.calls[0];
    expect(people.map(({ email }) => email)).toEqual([student.email]);
    expect(details).toMatchObject({ reason: "No habrá tutoría", canceledBy: "admin" });
  });

  it("no debería cancelar la de un tutor activo, una que ya empezó ni una que no existe", async () => {
    const { id } = await createOpenSession();
    const started = await createOpenSession({ startsAt: past() });

    signInAs(admin);
    expect(await cancelSuspendedTutorSession(id)).toHaveProperty("error");

    await suspend();
    expect(await cancelSuspendedTutorSession(started.id)).toHaveProperty("error");
    expect(await cancelSuspendedTutorSession(999)).toHaveProperty("error");

    // Una suspensión vencida ya no cuenta.
    await db.user.update({ where: { id: tutor.id }, data: { suspendedUntil: past() } });
    expect(await cancelSuspendedTutorSession(id)).toHaveProperty("error");

    expect(await statusOf(id)).toBe("published");
    expect(await statusOf(started.id)).toBe("published");
    expect(sendOpenSessionCanceledEmails).not.toHaveBeenCalled();
  });

  it("debería cancelar solo una vez si el tutor y el admin lo hacen a la vez", async () => {
    const { id } = await createOpenSession();
    const [byTutor, byAdmin] = await inOrder(
      () => {
        signInAs(tutor);
        return cancelOpenSession(id);
      },
      async () => {
        // El tutor ya espera el candado cuando lo suspenden.
        await db.user.update({ where: { id: tutor.id }, data: { suspendedAt: new Date() } });
        signInAs(admin);
        return cancelSuspendedTutorSession(id);
      }
    );

    expect(byTutor).toHaveProperty("success");
    expect(byAdmin).toHaveProperty("error");
    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledTimes(1);
  });
});
