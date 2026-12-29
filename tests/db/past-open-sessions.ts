import { vi, expect } from "vitest";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

type Participation = { studentId: string } & Record<string, unknown>;

/**
 * Una tutoría abierta de una hora que empieza dentro de `offset` ms (negativo: ya
 * empezó), con sus inscripciones en el orden dado.
 */
export async function createOpenSession(
  offset: number,
  participations: Participation[] = [],
  overrides = {}
) {
  const { id, startsAt } = await db.openSession.create({
    data: {
      tutorId: FICTIONAL_USERS.tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      startsAt: new Date(Date.now() + offset),
      duration: 60,
      price: 2,
      capacity: 10,
      topic: "Tema de prueba",
      online: false,
      place: "Biblioteca",
      ...overrides,
    },
  });
  const participantIds: number[] = [];
  for (const data of participations) {
    const participant = await db.openSessionParticipant.create({
      data: { openSessionId: id, ...data },
    });
    participantIds.push(participant.id);
  }
  return { id, startsAt, participantIds };
}

export const createReport = (openParticipantId: number, reporterId: string, status = "open") =>
  db.sessionReport.create({
    data: { openParticipantId, reporterId, description: "Reporte de prueba", status },
  });

/**
 * Retiene la fila de una inscripción en otra conexión, lanza las llamadas a la vez y
 * la suelta cuando todas esperan por ella: el cruce ocurre siempre, no según la suerte.
 */
export async function runTogetherOnParticipant<T>(
  participantId: number,
  calls: (() => Promise<T>)[]
): Promise<T[]> {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld = () => {};
  const held = new Promise<void>((resolve) => (markHeld = resolve));
  const holder = db.$transaction(async (tx) => {
    await tx.$executeRaw`
      SELECT 1 FROM open_session_participants WHERE id = ${participantId} FOR UPDATE`;
    markHeld();
    await released;
  });
  await Promise.race([held, holder]);

  const results = Promise.all(calls.map((call) => call()));
  try {
    await vi.waitFor(
      async () => {
        const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
          SELECT count(DISTINCT pid)::int AS waiting FROM pg_locks WHERE NOT granted`;
        expect(waiting, "conexiones esperando la fila").toBe(calls.length);
      },
      { timeout: 4_000, interval: 25 }
    );
  } finally {
    release();
    await Promise.allSettled([holder, results]);
  }
  return results;
}
