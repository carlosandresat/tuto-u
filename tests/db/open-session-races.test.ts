import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelOpenSession,
  joinOpenSession,
  publishOpenSession,
  type OpenSessionActionResult,
} from "@/actions/open-sessions";
import { acceptSession } from "@/actions/sessions-data";
import { db } from "@/lib/db";
import { sendOpenSessionCanceledEmails, sendOpenSessionJoinedEmail } from "@/lib/open-session-mail";
import { JOIN_LIMIT } from "@/lib/open-session-rules";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import {
  bookableStart,
  holdTutorLock,
  resetDatabase,
  runTogether,
  signInAs,
  waitForWaiters,
} from "./helpers";

vi.mock("@/lib/open-session-mail", () => ({
  sendOpenSessionJoinedEmail: vi.fn(async () => ({ ok: true })),
  sendOpenSessionCanceledEmails: vi.fn(async () => ({ ok: true })),
}));

const { tutor, mentor, student, otherStudent } = FICTIONAL_USERS;
const courseId = FICTIONAL_COURSES.regular.id;
const ROUNDS = [1, 2, 3];
const SIMULTANEOUS = 6;

const createOpenSession = (tutorId: string, hour = 10, overrides = {}) =>
  db.openSession.create({
    data: {
      tutorId,
      courseId,
      startsAt: bookableStart(hour),
      duration: 60,
      price: 2,
      capacity: 5,
      topic: "Tema de prueba",
      online: false,
      place: "Biblioteca",
      ...overrides,
    },
  });

/** La acción lee la sesión al empezar, así que varias personas pueden actuar a la vez. */
const as =
  <T>(user: { id: string }, action: () => Promise<T>) =>
  () => {
    signInAs(user);
    return action();
  };

const publishAt = (hour: number) => () =>
  publishOpenSession({
    courseId,
    startsAt: bookableStart(hour).toISOString(),
    duration: 120,
    price: 2,
    capacity: 5,
    topic: "Tema de prueba",
    online: false,
    place: "Biblioteca",
  });

const countJoined = (openSessionId?: number) =>
  db.openSessionParticipant.count({ where: { openSessionId, status: "joined" } });
const successes = (results: OpenSessionActionResult[]) =>
  results.filter((result) => "success" in result);
const errors = (results: OpenSessionActionResult[]) =>
  results.filter((result) => "error" in result);

/**
 * Como `runTogether`, con el candado de los dos tutores tomado: dos acciones sobre
 * tutores distintos llegan ambas a la espera antes de que alguna avance.
 */
async function runAcrossTutors<T>(calls: (() => Promise<T>)[]): Promise<T[]> {
  const locks = [await holdTutorLock(tutor.id), await holdTutorLock(mentor.id)];
  const results = Promise.all(calls.map((call) => call()));
  try {
    await waitForWaiters(calls.length);
  } finally {
    locks.forEach((lock) => lock.release());
    await Promise.allSettled([...locks.map((lock) => lock.done), results]);
  }
  return results;
}

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
});

describe("unirse a la vez", () => {
  it("debería admitir a todos aunque sean más que las conexiones disponibles", async () => {
    const people = await db.user.createManyAndReturn({
      data: Array.from({ length: 15 }, (_, i) => ({
        id: `ajeno-${i}`,
        username: `ajeno${i}`,
        email: `ajeno${i}@example.com`,
        universityId: "univ_yachay",
      })),
      select: { id: true },
    });
    const { id } = await createOpenSession(tutor.id, 10, { capacity: people.length });

    // Pasados los 2 s que Prisma espera por defecto, quien no tiene conexión falla.
    const lock = await holdTutorLock(tutor.id);
    const results = Promise.all(people.map((person) => as(person, () => joinOpenSession(id))()));
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    lock.release();

    expect(errors(await results)).toEqual([]);
    expect(await countJoined(id)).toBe(people.length);
    await lock.done;
  });

  it.each(ROUNDS)("debería dar el último cupo a una sola persona (ronda %i)", async () => {
    // Más personas que los usuarios ficticios: cuentas vacías, solo de esta prueba.
    const people = await db.user.createManyAndReturn({
      data: Array.from({ length: SIMULTANEOUS }, (_, i) => ({
        id: `ajeno-${i}`,
        username: `ajeno${i}`,
        email: `ajeno${i}@example.com`,
        universityId: "univ_yachay",
      })),
      select: { id: true },
    });
    const { id } = await createOpenSession(tutor.id, 10, { capacity: 2 });
    await db.openSessionParticipant.create({
      data: { openSessionId: id, studentId: student.id },
    });

    const results = await runTogether(
      tutor.id,
      people.map((person) => as(person, () => joinOpenSession(id)))
    );

    expect(await countJoined(id)).toBe(2);
    expect(successes(results)).toHaveLength(1);
    expect(errors(results)).toEqual(
      Array(SIMULTANEOUS - 1).fill({ error: "Ya no quedan cupos." })
    );
    expect(sendOpenSessionJoinedEmail).toHaveBeenCalledTimes(1);
  });

  it.each(ROUNDS)("debería inscribir una sola vez a quien envía varias veces (ronda %i)", async () => {
    const { id } = await createOpenSession(tutor.id);

    const results = await runTogether(
      tutor.id,
      Array.from({ length: SIMULTANEOUS }, () => as(student, () => joinOpenSession(id)))
    );

    expect(await db.openSessionParticipant.count()).toBe(1);
    expect(successes(results)).toHaveLength(1);
    expect(errors(results)).toEqual(
      Array(SIMULTANEOUS - 1).fill({ error: "Ya estás en esta tutoría." })
    );
    expect(sendOpenSessionJoinedEmail).toHaveBeenCalledTimes(1);
  });

  it.each(ROUNDS)("debería respetar el límite diario con tutores distintos (ronda %i)", async () => {
    const past = await db.openSession.createManyAndReturn({
      data: Array.from({ length: JOIN_LIMIT - 1 }, (_, i) => ({
        tutorId: tutor.id,
        courseId,
        startsAt: new Date(Date.now() - (i + 1) * 86_400_000),
        duration: 60,
        price: 0,
        capacity: 5,
        topic: "Tema de prueba",
        online: false,
      })),
      select: { id: true },
    });
    await db.openSessionParticipant.createMany({
      data: past.map(({ id }) => ({ openSessionId: id, studentId: student.id })),
    });
    const first = await createOpenSession(tutor.id, 10);
    const second = await createOpenSession(mentor.id, 14);

    const results = await runAcrossTutors(
      [first, second].map(({ id }) => as(student, () => joinOpenSession(id)))
    );

    expect(successes(results)).toHaveLength(1);
    expect(errors(results)).toEqual([
      { error: expect.stringContaining(`${JOIN_LIMIT} tutorías abiertas cada 24 horas`) },
    ]);
    expect(await countJoined()).toBe(JOIN_LIMIT);
  });

  it.each(ROUNDS)("no debería dejar a nadie en dos tutorías a la misma hora (ronda %i)", async () => {
    const first = await createOpenSession(tutor.id, 10);
    const second = await createOpenSession(mentor.id, 10);

    const results = await runAcrossTutors(
      [first, second].map(({ id }) => as(student, () => joinOpenSession(id)))
    );

    expect(successes(results)).toHaveLength(1);
    expect(await countJoined()).toBe(1);
  });

  it.each(ROUNDS)("no debería bloquear a dos tutores que se unen cada uno a la del otro (ronda %i)", async () => {
    const ofTutor = await createOpenSession(tutor.id, 10);
    const ofMentor = await createOpenSession(mentor.id, 14);

    const results = await runAcrossTutors([
      as(mentor, () => joinOpenSession(ofTutor.id)),
      as(tutor, () => joinOpenSession(ofMentor.id)),
    ]);

    expect(successes(results)).toHaveLength(2);
    expect(await countJoined()).toBe(2);
  });
});

describe("publicar a la vez", () => {
  it.each(ROUNDS)("debería quedar una sola de dos que se cruzan (ronda %i)", async () => {
    const results = await runTogether(tutor.id, [
      as(tutor, publishAt(10)),
      as(tutor, publishAt(11)),
    ]);

    expect(successes(results)).toHaveLength(1);
    expect(errors(results)).toEqual([
      { error: "Ya tienes otra tutoría que se cruza con ese horario." },
    ]);
    expect(await db.openSession.count()).toBe(1);
  });

  it.each(ROUNDS)("debería ganar una entre publicar y aceptar una individual (ronda %i)", async () => {
    const { id } = await db.individualSession.create({
      data: {
        studentId: student.id,
        tutorId: tutor.id,
        courseId,
        sessionDateTime: bookableStart(11),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "requested",
      },
    });

    const results = await runTogether(tutor.id, [
      as(tutor, publishAt(10)),
      as(tutor, () => acceptSession(id, { place: "Biblioteca" })),
    ]);

    expect(successes(results)).toHaveLength(1);
    const accepted = await db.individualSession.count({ where: { status: "accepted" } });
    expect(accepted + (await db.openSession.count())).toBe(1);
  });

  it.each(ROUNDS)("debería ganar una entre publicar y unirse a otra a esa hora (ronda %i)", async () => {
    const { id } = await createOpenSession(mentor.id, 11);

    const results = await runAcrossTutors([
      as(tutor, publishAt(10)),
      as(tutor, () => joinOpenSession(id)),
    ]);

    expect(successes(results)).toHaveLength(1);
    const published = await db.openSession.count({ where: { tutorId: tutor.id } });
    expect(published + (await countJoined())).toBe(1);
  });
});

describe("unirse mientras el tutor cancela", () => {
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

  const notified = () =>
    vi.mocked(sendOpenSessionCanceledEmails).mock.calls.flatMap(([people]) =>
      people.map(({ email }) => email)
    );

  it("debería avisar también a quien entra justo antes", async () => {
    const { id } = await createOpenSession(tutor.id);
    await db.openSessionParticipant.create({
      data: { openSessionId: id, studentId: otherStudent.id },
    });

    const [join, cancel] = await inOrder(
      as(student, () => joinOpenSession(id)),
      as(tutor, () => cancelOpenSession(id))
    );

    expect(join).toHaveProperty("success");
    expect(cancel).toHaveProperty("success");
    expect(notified().sort()).toEqual([student.email, otherStudent.email].sort());
  });

  it("no debería inscribir a quien llega después", async () => {
    const { id } = await createOpenSession(tutor.id);

    const [cancel, join] = await inOrder(
      as(tutor, () => cancelOpenSession(id)),
      as(student, () => joinOpenSession(id))
    );

    expect(cancel).toHaveProperty("success");
    expect(join).toEqual({ error: "Esta tutoría abierta ya no está disponible." });
    expect(await db.openSessionParticipant.count()).toBe(0);
    expect(notified()).toEqual([]);
  });
});
