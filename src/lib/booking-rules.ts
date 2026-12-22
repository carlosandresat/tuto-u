/**
 * Reglas de reserva de una tutoría individual.
 *
 * Archivo puro (solo depende de `app-time`, también puro): lo importan los
 * esquemas (cliente y servidor) y el cálculo de horarios libres.
 */
import { getAppHour, utcSlotToAppSlot, type WeeklySlot } from "@/lib/app-time";

const MS_PER_HOUR = 60 * 60 * 1000;

/** Anticipación mínima para solicitar una tutoría. */
export const MIN_ADVANCE_MS = 8 * 60 * 60 * 1000;

/** Días hacia adelante en los que se ofrecen horarios. */
export const BOOKING_HORIZON_DAYS = 14;

/** Primera y última hora de inicio que se ofrecen, en hora de Ecuador. */
export const FIRST_START_HOUR = 8;
export const LAST_START_HOUR = 23;

/**
 * Horas de Ecuador que un tutor puede declarar, de una en una: 8 es de 08:00 a
 * 09:00 y 23, de 23:00 a 24:00. Única definición: de aquí salen las opciones del
 * formulario y lo que acepta el servidor.
 */
export const AVAILABILITY_HOURS: readonly number[] = Array.from(
  { length: LAST_START_HOUR - FIRST_START_HOUR + 1 },
  (_, i) => FIRST_START_HOUR + i
);

/** ¿La hora UTC es una de las que ofrece el formulario? */
export function isOfferedAvailabilitySlot(slot: WeeklySlot): boolean {
  return AVAILABILITY_HOURS.includes(utcSlotToAppSlot(slot).timeSlot);
}

/** ¿El instante cae dentro de los días en los que se ofrecen horarios? El límite se incluye. */
export function isWithinBookingHorizon(
  start: Date,
  now: Date,
  horizonDays = BOOKING_HORIZON_DAYS
): boolean {
  return start.getTime() <= now.getTime() + horizonDays * 24 * MS_PER_HOUR;
}

/** ¿Es una hora de inicio que ofrece la app? En punto y dentro del horario, en Ecuador. */
export function isOfferedStartTime(start: Date): boolean {
  if (start.getTime() % MS_PER_HOUR !== 0) return false;
  const appHour = getAppHour(start);
  return appHour >= FIRST_START_HOUR && appHour <= LAST_START_HOUR;
}

/** Días después de una tutoría en los que la app sigue pidiendo calificarla. */
export const RATING_PROMPT_DAYS = 30;
