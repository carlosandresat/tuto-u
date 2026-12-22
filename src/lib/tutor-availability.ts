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

/**
 * Bloques semanales UTC que cubren una hora de inicio.
 *
 * El tutor declara bloques de 2 h: una fila `{ dayOfWeek, timeSlot }` cubre
 * `timeSlot` y la hora siguiente. Por eso una sesión que empieza a la hora H
 * cae dentro de lo declarado si existe la fila de H o la de H-1 (con paso de
 * día a medianoche). Es la regla de `listFreeSlots`.
 */
export function slotCandidates({ dayOfWeek, timeSlot }: WeeklySlot): WeeklySlot[] {
  const previousTimeSlot = timeSlot === 0 ? 23 : timeSlot - 1;
  const previousDayOfWeek = timeSlot === 0 ? (dayOfWeek + 6) % 7 : dayOfWeek;
  return [
    { dayOfWeek, timeSlot },
    { dayOfWeek: previousDayOfWeek, timeSlot: previousTimeSlot },
  ];
}

/** ¿El tutor declaró disponibilidad para una sesión que empieza en este instante UTC? */
export async function isSlotDeclared(
  tutorId: string,
  sessionDateTimeUtc: Date | string
): Promise<boolean> {
  const start = new Date(sessionDateTimeUtc);
  const slot = await db.tutorAvailability.findFirst({
    where: {
      tutorId,
      OR: slotCandidates({ dayOfWeek: start.getUTCDay(), timeSlot: start.getUTCHours() }),
    },
    select: { id: true },
  });
  return slot !== null;
}

/** Tiempo que una sesión aceptada ocupa al tutor: `[start, start + duration)`, en minutos. */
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

/**
 * Horas de inicio (instantes UTC, en punto) que un tutor puede recibir:
 * declaradas en su disponibilidad semanal (regla de bloques de 2 h), dentro
 * del horario que ofrece la app (FIRST_START_HOUR–LAST_START_HOUR en
 * Ecuador), con la anticipación mínima y sin chocar con una sesión aceptada.
 * Una hora cuenta como libre si su primera hora no está ocupada; la duración
 * elegida se vuelve a comprobar al solicitar (`hasAcceptedConflict`).
 */
export function listFreeSlots({
  availability,
  busy,
  now,
  horizonDays = BOOKING_HORIZON_DAYS,
}: {
  availability: WeeklySlot[];
  busy: BusyInterval[];
  now: Date;
  horizonDays?: number;
}): Date[] {
  const declared = new Set(availability.map((a) => a.dayOfWeek * 24 + a.timeSlot));
  const first = Math.ceil((now.getTime() + MIN_ADVANCE_MS) / MS_PER_HOUR) * MS_PER_HOUR;
  const slots: Date[] = [];

  for (
    let start = new Date(first);
    isWithinBookingHorizon(start, now, horizonDays);
    start = new Date(start.getTime() + MS_PER_HOUR)
  ) {
    if (!isOfferedStartTime(start)) continue;

    const isDeclared = slotCandidates({
      dayOfWeek: start.getUTCDay(),
      timeSlot: start.getUTCHours(),
    }).some((c) => declared.has(c.dayOfWeek * 24 + c.timeSlot));
    if (!isDeclared || overlapsBusy(start, 60, busy)) continue;

    slots.push(start);
  }
  return slots;
}

/** `db` o el cliente de una transacción. */
type SessionReader = Pick<Prisma.TransactionClient, "individualSession">;

/**
 * Sesiones aceptadas de cada tutor que pueden ocuparlo entre `from` y `to`,
 * sin contar `ignoredSessionId`.
 */
export async function getBusyIntervals(
  tutorIds: string[],
  from: Date,
  to: Date,
  client: SessionReader = db,
  ignoredSessionId?: number
): Promise<Map<string, BusyInterval[]>> {
  const rows = await client.individualSession.findMany({
    where: {
      tutorId: { in: tutorIds },
      status: "accepted",
      ...(ignoredSessionId === undefined ? {} : { id: { not: ignoredSessionId } }),
      sessionDateTime: { gte: new Date(from.getTime() - BUSY_LOOKBACK_MS), lt: to },
    },
    select: { tutorId: true, sessionDateTime: true, duration: true },
  });

  const busy = new Map<string, BusyInterval[]>();
  for (const row of rows) {
    const list = busy.get(row.tutorId) ?? [];
    list.push({ start: row.sessionDateTime, duration: row.duration });
    busy.set(row.tutorId, list);
  }
  return busy;
}

/**
 * ¿El tutor ya tiene una sesión aceptada que choca con esta? Si el resultado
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
