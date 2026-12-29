import { beforeEach, describe, expect, it, vi } from "vitest";
import { joinOpenSession } from "@/actions/open-sessions";
import { acceptSession } from "@/actions/sessions-data";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import {
  bookableStart,
  holdTutorLock,
  resetDatabase,
  signInAs,
  waitForWaiters,
} from "./helpers";

vi.mock("@/lib/open-session-mail", () => ({
  sendOpenSessionJoinedEmail: vi.fn(async () => ({ ok: true })),
  sendOpenSessionCanceledEmails: vi.fn(async () => ({ ok: true })),
}));

const { tutor, mentor, student } = FICTIONAL_USERS;
const courseId = FICTIONAL_COURSES.regular.id;
const ROUNDS = [1, 2, 3];

const TUTOR_BUSY = {
  error:
    "Ya tienes otra tutoría que se cruza con este horario. Libera esa hora o rechaza esta solicitud.",
};
const STUDENT_BUSY = {
  error: "El estudiante ya no está disponible a esa hora. Puedes rechazar la solicitud.",
};

type Person = { id: string };

/** Una hora desde las `hour` de Ecuador. */
const createIndividual = (from: Person, to: Person, hour: number, status = "requested") =>
  db.individualSession.create({
    data: {
      studentId: from.id,
      tutorId: to.id,
      courseId,
      sessionDateTime: bookableStart(hour),
      duration: 60,
      price: 5,
      online: false,
      topic: "Tema de prueba",
      status,
    },
  });

/** Dos horas desde las 10:00 de Ecuador. */
const createOpenSession = (by: Person, joined: Person[] = []) =>
  db.openSession.create({
    data: {
      tutorId: by.id,
      courseId,
      startsAt: bookableStart(10),
      duration: 120,
      price: 3,
      capacity: 5,
      topic: "Repaso",
      online: false,
      place: "Biblioteca",
      participants: {
        create: joined.map(({ id }) => ({ studentId: id })),
      },
    },
  });

/** La acción lee la sesión al empezar, así que varias personas pueden actuar a la vez. */
const accept = (by: Person, id: number) => () => {
  signInAs(by);
  return acceptSession(id, { place: "Biblioteca" });
};

const join = (by: Person, id: number) => () => {
  signInAs(by);
  return joinOpenSession(id);
};

const countAccepted = () => db.individualSession.count({ where: { status: "accepted" } });
const countJoined = () => db.openSessionParticipant.count({ where: { status: "joined" } });

beforeEach(resetDatabase);

describe("aceptar cuando alguien ya tiene otra tutoría a esa hora", () => {
  it("no debería aceptar si el estudiante se unió después a una abierta que se cruza", async () => {
    const { id } = await createIndividual(student, tutor, 11);
    const open = await createOpenSession(mentor);
    expect(await join(student, open.id)()).toHaveProperty("success");

    expect(await accept(tutor, id)()).toEqual(STUDENT_BUSY);
    expect(await countAccepted()).toBe(0);
  });

  it("no debería aceptar si otro tutor ya aceptó al estudiante a esa hora", async () => {
    await createIndividual(student, mentor, 11, "accepted");
    const { id } = await createIndividual(student, tutor, 11);

    expect(await accept(tutor, id)()).toEqual(STUDENT_BUSY);
  });

  it("no debería aceptar si el estudiante da otra tutoría a esa hora", async () => {
    await createOpenSession(mentor);
    const { id } = await createIndividual(mentor, tutor, 11);

    expect(await accept(tutor, id)()).toEqual(STUDENT_BUSY);
  });

  it("no debería aceptar si el tutor está en otra como estudiante", async () => {
    await createOpenSession(mentor, [tutor]);
    const fromOpen = await createIndividual(student, tutor, 11);
    await createIndividual(tutor, mentor, 14, "accepted");
    const fromIndividual = await createIndividual(student, tutor, 14);

    expect(await accept(tutor, fromOpen.id)()).toEqual(TUTOR_BUSY);
    expect(await accept(tutor, fromIndividual.id)()).toEqual(TUTOR_BUSY);
  });

  it("debería aceptar si la otra termina justo al empezar, o si ya salió de ella", async () => {
    await createOpenSession(mentor, [student]);
    const after = await createIndividual(student, tutor, 12);
    expect(await accept(tutor, after.id)()).toHaveProperty("success");

    await db.openSessionParticipant.updateMany({ data: { status: "left" } });
    const during = await createIndividual(student, tutor, 10);
    expect(await accept(tutor, during.id)()).toHaveProperty("success");
  });
});

describe("aceptar a la vez que otra acción de las mismas personas", () => {
  /** Retiene la agenda de los dos tutores hasta que todas las llamadas esperan un candado. */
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

  /**
   * `first` se queda esperando la agenda de `holder`, ya con el candado del estudiante,
   * y `second` tiene que esperarlo. Si no lo tomara, no esperaría y la prueba falla.
   */
  async function inOrder<A, B>(holder: Person, first: () => Promise<A>, second: () => Promise<B>) {
    const lock = await holdTutorLock(holder.id);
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

  it("no debería aceptar si el estudiante se está uniendo a otra", async () => {
    const { id } = await createIndividual(student, tutor, 11);
    const open = await createOpenSession(mentor);

    const [joined, accepted] = await inOrder(mentor, join(student, open.id), accept(tutor, id));

    expect(joined).toHaveProperty("success");
    expect(accepted).toEqual(STUDENT_BUSY);
    expect(await countAccepted()).toBe(0);
  });

  it("no debería dejar que el estudiante se una si le están aceptando otra", async () => {
    const { id } = await createIndividual(student, tutor, 11);
    const open = await createOpenSession(mentor);

    const [accepted, joined] = await inOrder(tutor, accept(tutor, id), join(student, open.id));

    expect(accepted).toHaveProperty("success");
    expect(joined).toEqual({ error: "Ya tienes otra tutoría que se cruza con ese horario." });
    expect(await countJoined()).toBe(0);
  });

  it.each(ROUNDS)("debería ganar uno de dos tutores que aceptan al mismo estudiante (ronda %i)", async () => {
    const first = await createIndividual(student, tutor, 11);
    const second = await createIndividual(student, mentor, 11);

    const results = await runAcrossTutors([accept(tutor, first.id), accept(mentor, second.id)]);

    expect(results.filter((result) => "success" in result)).toHaveLength(1);
    expect(results.filter((result) => "error" in result)).toEqual([STUDENT_BUSY]);
    expect(await countAccepted()).toBe(1);
  });

  it.each(ROUNDS)("no debería bloquear a dos personas que se aceptan mutuamente (ronda %i)", async () => {
    const toTutor = await createIndividual(mentor, tutor, 10);
    const toMentor = await createIndividual(tutor, mentor, 14);

    const results = await runAcrossTutors([accept(tutor, toTutor.id), accept(mentor, toMentor.id)]);

    expect(results.filter((result) => "success" in result)).toHaveLength(2);
    expect(await countAccepted()).toBe(2);
  });
});
