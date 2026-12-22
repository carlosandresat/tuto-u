import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { requestIndividualSession } from "@/actions/session-request";
import { acceptSession } from "@/actions/sessions-data";
import { db } from "@/lib/db";
import { withTutorScheduleLock } from "@/lib/tutor-schedule-lock";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, mentor, student, otherStudent } = FICTIONAL_USERS;
const ROUNDS = [1, 2, 3];
// Con el candado y la consulta de quién espera, caben en las 10 conexiones del pool.
const SIMULTANEOUS = 6;

/** Toma el candado de un tutor en otra conexión y lo mantiene hasta `release`. */
async function holdTutorLock(tutorId: string, onRelease = () => {}) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld = () => {};
  const held = new Promise<void>((resolve) => (markHeld = resolve));

  const done = withTutorScheduleLock(tutorId, async () => {
    markHeld();
    await released;
    onRelease();
  });
  await Promise.race([held, done]);
  return { release, done };
}

/** Espera a que Postgres informe de que `count` conexiones aguardan un candado. */
const waitForWaiters = (count: number) =>
  vi.waitFor(
    async () => {
      const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted`;
      expect(waiting, "conexiones esperando el candado").toBe(count);
    },
    { timeout: 4_000, interval: 25 }
  );

/**
 * Corre las llamadas a la vez y las suelta juntas cuando todas llegaron al
 * candado del tutor. Así el cruce ocurre siempre, no según la suerte, y una
 * acción que dejara de usar el candado falla en todas las rondas.
 */
async function runTogether<T>(tutorId: string, calls: (() => Promise<T>)[]): Promise<T[]> {
  const lock = await holdTutorLock(tutorId);
  const results = Promise.all(calls.map((call) => call()));
  try {
    await waitForWaiters(calls.length);
  } finally {
    lock.release();
    await Promise.allSettled([lock.done, results]);
  }
  return results;
}

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
});

describe("reservas simultáneas", () => {
  it.each(ROUNDS)("debería crear una sola solicitud ante envíos idénticos (ronda %i)", async () => {
    signInAs(student);
    const request = () =>
      requestIndividualSession({
        studentId: student.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart().toISOString(),
        duration: 60,
        price: 5,
        place: "Biblioteca",
        online: false,
        topic: "Tema de prueba",
      });

    const results = await runTogether(tutor.id, Array(SIMULTANEOUS).fill(request));

    expect(await db.individualSession.count()).toBe(1);
    // La que crea la solicitud redirige y no devuelve nada.
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(results.filter((result) => result !== undefined)).toEqual(
      Array(SIMULTANEOUS - 1).fill({
        error_message: "Ya tienes una solicitud con este tutor para ese mismo horario",
      })
    );
  });

  it.each(ROUNDS)("debería aceptar una sola de varias solicitudes que se cruzan (ronda %i)", async () => {
    // Dos horas desde las 10:00 y una hora desde las 11:00: todas se cruzan.
    const requests = await db.individualSession.createManyAndReturn({
      data: Array.from({ length: SIMULTANEOUS }, (_, index) => ({
        studentId: index % 2 === 0 ? student.id : otherStudent.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart(index % 2 === 0 ? 10 : 11),
        duration: index % 2 === 0 ? 120 : 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "requested",
      })),
      select: { id: true },
    });
    signInAs(tutor);

    const results = await runTogether(
      tutor.id,
      requests.map(({ id }) => () => acceptSession(id, { place: "Biblioteca" }))
    );

    expect(await db.individualSession.count({ where: { status: "accepted" } })).toBe(1);
    expect(results.filter((result) => "success" in result)).toHaveLength(1);
    expect(results.filter((result) => "error" in result)).toEqual(
      Array(SIMULTANEOUS - 1).fill({
        error: expect.stringContaining("Ya aceptaste otra tutoría que se cruza"),
      })
    );
  });

  it.each(ROUNDS)("debería aceptar una sola vez la misma solicitud enviada dos veces (ronda %i)", async () => {
    const { id } = await db.individualSession.create({
      data: {
        studentId: student.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart(),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "requested",
      },
      select: { id: true },
    });
    signInAs(tutor);
    const accept = () => acceptSession(id, { place: "Biblioteca" });

    const results = await runTogether(tutor.id, [accept, accept]);

    expect(await db.individualSession.count({ where: { status: "accepted" } })).toBe(1);
    expect(results.filter((result) => "success" in result)).toHaveLength(1);
    expect(results.filter((result) => "error" in result)).toEqual([
      { error: "La sesión ya no está disponible para esta acción." },
    ]);
  });
});

describe("candado de la agenda del tutor", () => {
  it("debería hacer esperar al mismo tutor y no a otro", async () => {
    // Sin medir tiempos: Postgres dice quién espera y `events` guarda el orden.
    const events: string[] = [];
    const first = await holdTutorLock(tutor.id, () => events.push("primera del tutor"));
    const second = withTutorScheduleLock(tutor.id, async () => {
      events.push("segunda del tutor");
    });
    try {
      await waitForWaiters(1);
      await withTutorScheduleLock(mentor.id, async () => {
        events.push("otro tutor");
      });
    } finally {
      first.release();
      await Promise.allSettled([first.done, second]);
    }

    expect(events).toEqual(["otro tutor", "primera del tutor", "segunda del tutor"]);
  });
});
