import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { hasAcceptedConflict, overlapsBusy } from "@/lib/tutor-availability";
import { lockTutorSchedule } from "@/lib/tutor-schedule-lock";

const MS_PER_MINUTE = 60 * 1000;
// Como en tutor-availability: ninguna sesión dura un día.
const LOOKBACK_MS = 24 * 60 * MS_PER_MINUTE;
const LOCK_WAIT = { maxWait: 10_000, timeout: 15_000 };

/**
 * Candado de la agenda de una persona: unirse a una abierta, publicarla y que se
 * acepte una individual suya van de una en una. Sin él, unirse a la vez a sesiones
 * de tutores distintos se saltaría el límite diario y el cruce de horarios.
 *
 * Se toma SIEMPRE antes que el del tutor. Como su clave es otra, dos personas que
 * se unen cada una a la sesión de la otra no se esperan en círculo.
 */
export const lockOpenSessionJoins = async (tx: Prisma.TransactionClient, userId: string) => {
  const key = `open-session-join:${userId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
};

/**
 * Ejecuta `run` con los dos candados, en ese orden: el de la persona que actúa y
 * el de la agenda del tutor. Valen las mismas reglas que en
 * `withTutorScheduleLock`: solo `tx` y nada lento dentro.
 *
 * Quien espera un candado ocupa una conexión. Si muchas personas se unen a la vez,
 * las demás esperan una libre: con los 2 s por defecto de Prisma recibirían un error
 * aunque haya cupo.
 */
export const withOpenSessionLocks = <T>(
  userId: string,
  tutorId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> =>
  db.$transaction(
    async (tx) => {
      await lockOpenSessionJoins(tx, userId);
      await lockTutorSchedule(tx, tutorId);
      return run(tx);
    },
    LOCK_WAIT
  );

/**
 * Ejecuta `run` con los candados para aceptar una individual: el de cada
 * participante y el de la agenda del tutor. Los dos primeros van ordenados por id:
 * así no se bloquean entre sí dos personas que se aceptan una solicitud mutuamente.
 * Valen las mismas reglas que en `withOpenSessionLocks`.
 */
export const withAcceptanceLocks = <T>(
  tutorId: string,
  studentId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> =>
  db.$transaction(async (tx) => {
    for (const userId of [tutorId, studentId].sort()) {
      await lockOpenSessionJoins(tx, userId);
    }
    await lockTutorSchedule(tx, tutorId);
    return run(tx);
  }, LOCK_WAIT);

/**
 * ¿La persona ya tiene una tutoría que se cruza con esta? Cuenta las individuales
 * aceptadas, como estudiante o como tutor, las abiertas que publica y aquellas a
 * las que se unió. Llámala con el `tx` de `withOpenSessionLocks` o de
 * `withAcceptanceLocks`. Al aceptar, `ignoredSessionId` es la propia solicitud: si
 * otro envío ya la aceptó, no choca consigo misma.
 */
export async function hasAgendaConflict(
  tx: Prisma.TransactionClient,
  userId: string,
  start: Date,
  durationMinutes: number,
  ignoredSessionId?: number
): Promise<boolean> {
  if (await hasAcceptedConflict(userId, start, durationMinutes, tx, ignoredSessionId)) return true;

  const startsWithin = {
    gte: new Date(start.getTime() - LOOKBACK_MS),
    lt: new Date(start.getTime() + durationMinutes * MS_PER_MINUTE),
  };
  const asStudent = await tx.individualSession.findMany({
    where: {
      studentId: userId,
      status: "accepted",
      ...(ignoredSessionId === undefined ? {} : { id: { not: ignoredSessionId } }),
      sessionDateTime: startsWithin,
    },
    select: { sessionDateTime: true, duration: true },
  });
  const joined = await tx.openSession.findMany({
    where: {
      status: "published",
      startsAt: startsWithin,
      participants: { some: { studentId: userId, status: "joined" } },
    },
    select: { startsAt: true, duration: true },
  });

  return overlapsBusy(start, durationMinutes, [
    ...asStudent.map((row) => ({ start: row.sessionDateTime, duration: row.duration })),
    ...joined.map((row) => ({ start: row.startsAt, duration: row.duration })),
  ]);
}
