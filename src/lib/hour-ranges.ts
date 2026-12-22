/**
 * Horas sueltas ↔ franjas seguidas, en hora de Ecuador.
 *
 * Archivo puro: única definición de cómo se unen las horas declaradas por un
 * tutor. Lo usan el formulario, el perfil público y la copia de datos.
 */
import { formatAppHour, utcSlotToAppSlot, type WeeklySlot } from "@/lib/app-time";

/** Franja de horas en punto `[from, to)`; `to` es 24 si llega al final del día. */
export type HourRange = { from: number; to: number };

/** [16, 17, 9] → [{ from: 9, to: 10 }, { from: 16, to: 18 }]. Ordena e ignora repetidas. */
export function hoursToRanges(hours: readonly number[]): HourRange[] {
  const ranges: HourRange[] = [];
  for (const hour of Array.from(new Set(hours)).sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last?.to === hour) last.to = hour + 1;
    else ranges.push({ from: hour, to: hour + 1 });
  }
  return ranges;
}

/** { from: 16, to: 18 } → [16, 17]. */
export function rangeToHours({ from, to }: HourRange): number[] {
  return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
}

/** "16:00 – 20:00"; una franja que llega al final del día termina en "24:00". */
export function formatHourRange({ from, to }: HourRange): string {
  return `${formatAppHour(from)} – ${formatAppHour(to)}`;
}

/**
 * Disponibilidad guardada (una fila UTC por hora) → franjas de Ecuador por día.
 * Solo los días con horas; la semana empieza el lunes.
 */
export function getWeeklyRanges(
  availability: WeeklySlot[]
): { dayOfWeek: number; ranges: HourRange[] }[] {
  const appSlots = availability.map(utcSlotToAppSlot);
  return [1, 2, 3, 4, 5, 6, 0]
    .map((dayOfWeek) => ({
      dayOfWeek,
      ranges: hoursToRanges(
        appSlots.filter((slot) => slot.dayOfWeek === dayOfWeek).map((slot) => slot.timeSlot)
      ),
    }))
    .filter((day) => day.ranges.length > 0);
}
