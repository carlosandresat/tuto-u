import { appDateTimeToUtc, formatAppClock, formatAppWeekdayDate, getAppDateKey } from "@/lib/app-time";

/**
 * Inicio del próximo semestre: lunes 15 de febrero de 2027, 07:00 en Ecuador.
 * Única fuente de la fecha: de aquí salen la cuenta regresiva y el texto visible.
 */
export const SEMESTER_START = appDateTimeToUtc(new Date(2027, 1, 15), 7);

/** "lunes 15 de febrero de 2027 - 07:00", en hora de Ecuador. */
export const SEMESTER_START_LABEL = `${formatAppWeekdayDate(SEMESTER_START)} de ${getAppDateKey(
  SEMESTER_START
).slice(0, 4)} - ${formatAppClock(SEMESTER_START)}`;

export interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Tiempo que falta para `target`, o null si ya llegó. */
export function getTimeRemaining(target: Date, nowMs: number): TimeRemaining | null {
  const difference = target.getTime() - nowMs;
  if (difference <= 0) return null;

  const totalSeconds = Math.floor(difference / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}
