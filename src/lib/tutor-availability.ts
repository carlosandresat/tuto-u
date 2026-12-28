import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { WeeklySlot } from "@/lib/app-time";
import {
  BOOKING_HORIZON_DAYS,
  MIN_ADVANCE_MS,
  isOfferedStartTime,
  isWithinBookingHorizon,
} from "@/lib/booking-rules";

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
// Ninguna sesión dura un día: basta mirar 24 h hacia atrás para encontrar
// las que todavía ocupan al tutor al inicio de una ventana.
const BUSY_LOOKBACK_MS = 24 * MS_PER_HOUR;
const HOURS_PER_WEEK = 7 * 24;

/**
 * Horas de la semana UTC (0 = domingo 00:00 … 167 = sábado 23:00) que cubren
 * las filas declaradas. Única definición de la regla: cada fila
 * `{ dayOfWeek, timeSlot }` es una hora.
 */
function declaredWeekHours(availability: WeeklySlot[]): Set<number> {
  return new Set(availability.map(({ dayOfWeek, timeSlot }) => dayOfWeek * 24 + timeSlot));
}

/** Minutos seguidos declarados desde `start`: 0 si no lo está, `Infinity` si es toda la semana. */
function minutesUntilUndeclared(weekHours: Set<number>, start: Date): number {
  const firstHour = start.getUTCDay() * 24 + start.getUTCHours();
  let hours = 0;
  while (weekHours.has((firstHour + hours) % HOURS_PER_WEEK)) {
    hours++;
    if (hours === HOURS_PER_WEEK) return Infinity;
  }
  if (hours === 0) return 0;
  return hours * 60 - (start.getTime() % MS_PER_HOUR) / MS_PER_MINUTE;
}

/**
 * Minutos seguidos que el tutor tiene declarados desde este instante UTC. Una
 * sesión cabe si su duración no los supera; 0 significa que ni siquiera el
 * inicio está declarado. Dentro de `withTutorScheduleLock`, pásale su `tx`.
 */
export async function getDeclaredMinutes(
  tutorId: string,
  sessionDateTimeUtc: Date | string,
  client: Pick<Prisma.TransactionClient, "tutorAvailability"> = db
): Promise<number> {
  const availability = await client.tutorAvailability.findMany({
    where: { tutorId },
    select: { dayOfWeek: true, timeSlot: true },
  });
  return minutesUntilUndeclared(declaredWeekHours(availability), new Date(sessionDateTimeUtc));
}

/** Tiempo que una tutoría (individual aceptada o abierta publicada) ocupa al tutor: `[start, start + duration)`, en minutos. */
export type BusyInterval = { start: Date; duration: number };

/** ¿Una sesión de `durationMinutes` que empieza en `start` choca con alguno de `busy`? */
export function overlapsBusy(
  start: Date,
  durationMinutes: number,
  busy: BusyInterval[]
): boolean {
  const s = start.getTime();
  const e = s + durationMinutes * MS_PER_MINUTE;
  return busy.some((b) => {
    const bs = b.start.getTime();
    return bs < e && s < bs + b.duration * MS_PER_MINUTE;
  });
}

/** Minutos desde `start` hasta la próxima tutoría de `busy`; 0 si una ya lo ocupa. */
function minutesUntilBusy(start: Date, busy: BusyInterval[]): number {
  const s = start.getTime();
  const pending = busy
    .filter((b) => b.start.getTime() + b.duration * MS_PER_MINUTE > s)
    .map((b) => (b.start.getTime() - s) / MS_PER_MINUTE);
  return Math.max(0, Math.min(Infinity, ...pending));
}

/**
 * Horas de inicio (instantes UTC, en punto) que un tutor puede recibir, cada
 * una con las duraciones de `durations` que caben enteras: dentro de lo
 * declarado y antes de la próxima tutoría que ocupa al tutor. Los inicios respetan el
 * horario que ofrece la app (FIRST_START_HOUR–LAST_START_HOUR en Ecuador) y la
 * anticipación mínima; si no cabe ninguna duración, el inicio no aparece.
 * `requestIndividualSession` repite estas comprobaciones al solicitar.
 */
export function listFreeSlots({
  availability,
  durations,
  busy,
  now,
  horizonDays = BOOKING_HORIZON_DAYS,
}: {
  availability: WeeklySlot[];
  durations: number[];
  busy: BusyInterval[];
  now: Date;
  horizonDays?: number;
}): { start: Date; durations: number[] }[] {
  const weekHours = declaredWeekHours(availability);
  const first = Math.ceil((now.getTime() + MIN_ADVANCE_MS) / MS_PER_HOUR) * MS_PER_HOUR;
  const slots: { start: Date; durations: number[] }[] = [];

  for (
    let start = new Date(first);
    isWithinBookingHorizon(start, now, horizonDays);
    start = new Date(start.getTime() + MS_PER_HOUR)
  ) {
    if (!isOfferedStartTime(start)) continue;

    const freeMinutes = Math.min(
      minutesUntilUndeclared(weekHours, start),
      minutesUntilBusy(start, busy)
    );
    const fitting = durations.filter((duration) => duration <= freeMinutes);
    if (fitting.length > 0) slots.push({ start, durations: fitting });
  }
  return slots;
}

/**
 * Tutorías que pueden limitar los horarios que se ofrecen desde
 * `now`. Mira un día más allá del último inicio posible: una sesión que empiece
 * justo después también recorta la duración de ese inicio.
 */
export function getBusyIntervalsForBooking(
  tutorIds: string[],
  now: Date
): Promise<Map<string, BusyInterval[]>> {
  const until = new Date(now.getTime() + (BOOKING_HORIZON_DAYS + 1) * 24 * MS_PER_HOUR);
  return getBusyIntervals(tutorIds, now, until);
}

/** `db` o el cliente de una transacción. */
type SessionReader = Pick<Prisma.TransactionClient, "individualSession" | "openSession">;

/**
 * Tutorías de cada tutor que pueden ocuparlo entre `from` y `to`: individuales
 * aceptadas (sin contar `ignoredSessionId`) y abiertas publicadas. Una abierta
 * ocupa la hora desde que se publica, aunque nadie se haya unido.
 */
async function getBusyIntervals(
  tutorIds: string[],
  from: Date,
  to: Date,
  client: SessionReader = db,
  ignoredSessionId?: number
): Promise<Map<string, BusyInterval[]>> {
  const startsWithin = { gte: new Date(from.getTime() - BUSY_LOOKBACK_MS), lt: to };
  // Una tras otra: dentro de una transacción comparten la misma conexión.
  const individual = await client.individualSession.findMany({
    where: {
      tutorId: { in: tutorIds },
      status: "accepted",
      ...(ignoredSessionId === undefined ? {} : { id: { not: ignoredSessionId } }),
      sessionDateTime: startsWithin,
    },
    select: { tutorId: true, sessionDateTime: true, duration: true },
  });
  const open = await client.openSession.findMany({
    where: { tutorId: { in: tutorIds }, status: "published", startsAt: startsWithin },
    select: { tutorId: true, startsAt: true, duration: true },
  });

  const busy = new Map<string, BusyInterval[]>();
  const add = (tutorId: string, interval: BusyInterval) =>
    busy.set(tutorId, [...(busy.get(tutorId) ?? []), interval]);
  for (const row of individual) {
    add(row.tutorId, { start: row.sessionDateTime, duration: row.duration });
  }
  for (const row of open) add(row.tutorId, { start: row.startsAt, duration: row.duration });
  return busy;
}

/**
 * ¿El tutor ya tiene una tutoría (aceptada o abierta) que choca con esta? Si el resultado
 * decide una escritura, hay que llamarla dentro de `withTutorScheduleLock` y
 * pasarle su `tx`. Al aceptar, `ignoredSessionId` es la propia solicitud: si
 * otro envío ya la aceptó, no choca consigo misma.
 */
export async function hasAcceptedConflict(
  tutorId: string,
  start: Date | string,
  durationMinutes: number,
  client: SessionReader = db,
  ignoredSessionId?: number
): Promise<boolean> {
  const startDate = new Date(start);
  const end = new Date(startDate.getTime() + durationMinutes * MS_PER_MINUTE);
  const busy = await getBusyIntervals([tutorId], startDate, end, client, ignoredSessionId);
  return overlapsBusy(startDate, durationMinutes, busy.get(tutorId) ?? []);
}
