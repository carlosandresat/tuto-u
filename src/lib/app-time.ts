/**
 * Huso horario del producto. Yachay Tech está en Ecuador continental
 * (UTC-5, sin horario de verano).
 *
 * Los timestamps y la disponibilidad se guardan en UTC (ver CLAUDE.md,
 * "Time is UTC end-to-end"). La interfaz SIEMPRE muestra y recibe horas en
 * este huso, sin importar el huso del navegador ni el del servidor (D10 en
 * AUDITORIA.md). Por eso todo lo de este archivo es determinista: da el mismo
 * resultado en Vercel (UTC), en Ecuador y en cualquier otro país, y el HTML
 * del servidor coincide con el del navegador al hidratar.
 */
export const APP_TIME_ZONE = "America/Guayaquil";

/** Desfase fijo de Ecuador continental respecto de UTC, en horas. */
export const APP_UTC_OFFSET_HOURS = -5;

/** Rótulo para acompañar cualquier hora que la interfaz muestre o pida. */
export const APP_TIME_ZONE_LABEL = "Hora de Ecuador (UTC-5)";

const HOURS_PER_WEEK = 7 * 24;
const MS_PER_HOUR = 60 * 60 * 1000;

/** Un bloque semanal: día (0 = domingo … 6 = sábado) y hora (0–23). */
export type WeeklySlot = { dayOfWeek: number; timeSlot: number };

const shiftSlot = ({ dayOfWeek, timeSlot }: WeeklySlot, hours: number): WeeklySlot => {
  const total =
    (((dayOfWeek * 24 + timeSlot + hours) % HOURS_PER_WEEK) + HOURS_PER_WEEK) %
    HOURS_PER_WEEK;
  return { dayOfWeek: Math.floor(total / 24), timeSlot: total % 24 };
};

/** Bloque guardado en UTC → el mismo bloque en hora de Ecuador. */
export function utcSlotToAppSlot(slot: WeeklySlot): WeeklySlot {
  return shiftSlot(slot, APP_UTC_OFFSET_HOURS);
}

/** Bloque en hora de Ecuador → el bloque UTC que se guarda en la base. */
export function appSlotToUtcSlot(slot: WeeklySlot): WeeklySlot {
  return shiftSlot(slot, -APP_UTC_OFFSET_HOURS);
}

/**
 * Día elegido en un calendario + hora de Ecuador → instante UTC.
 *
 * `calendarDate` es lo que devuelve un `<Calendar>`: medianoche LOCAL del
 * navegador del día que la persona pulsó. Solo se usan su año, mes y día; la
 * hora local del navegador se ignora a propósito.
 */
export function appDateTimeToUtc(calendarDate: Date, hour: number, minute = 0): Date {
  return new Date(
    Date.UTC(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      calendarDate.getDate(),
      hour - APP_UTC_OFFSET_HOURS,
      minute
    )
  );
}

const toAppWallClock = (date: Date | string) =>
  new Date(new Date(date).getTime() + APP_UTC_OFFSET_HOURS * MS_PER_HOUR);

/** Día de la semana (0 = domingo) de un instante, en Ecuador. */
export function getAppDayOfWeek(date: Date | string): number {
  return toAppWallClock(date).getUTCDay();
}

/** Hora (0–23) de un instante, en Ecuador. */
export function getAppHour(date: Date | string): number {
  return toAppWallClock(date).getUTCHours();
}

/** "02:00 PM" — solo hora, huso fijo. */
export function formatAppTime(date: Date | string): string {
  return new Date(date).toLocaleTimeString("en-US", {
    timeZone: APP_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/** "21 de agosto de 2026, 21:00" — fecha y hora, huso fijo. */
export function formatAppDateTime(date: Date | string): string {
  return new Date(date).toLocaleDateString("es-ES", {
    timeZone: APP_TIME_ZONE,
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "21 ago 2026" — solo fecha, huso fijo. */
export function formatAppDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("es-ES", {
    timeZone: APP_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** "2026-12-17" — día del calendario en Ecuador; sirve de clave para agrupar. */
export function getAppDateKey(date: Date | string): string {
  return toAppWallClock(date).toISOString().slice(0, 10);
}

/** "16:00" — hora en formato de 24 h, huso fijo. */
export function formatAppClock(date: Date | string): string {
  return toAppWallClock(date).toISOString().slice(11, 16);
}

/** "jueves 17 de diciembre" — día de la semana y fecha, huso fijo. */
export function formatAppWeekdayDate(date: Date | string): string {
  return new Date(date)
    .toLocaleDateString("es-ES", {
      timeZone: APP_TIME_ZONE,
      weekday: "long",
      day: "numeric",
      month: "long",
    })
    .replace(",", "");
}
