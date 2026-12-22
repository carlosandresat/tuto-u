/**
 * Tipos y agrupación de los horarios libres que ve el formulario de solicitud.
 *
 * Archivo puro y sin dependencias de servidor: lo importan los componentes
 * cliente. Todo se agrupa en hora de Ecuador con los helpers de app-time, así
 * que el servidor y el navegador muestran los mismos días.
 */
import { getAppDateKey, getAppDayOfWeek, getAppHour } from "@/lib/app-time";
import type { SessionModality } from "@/lib/session-modality";

/** Un tutor que se puede elegir en el formulario. */
export type TutorOption = {
  id: string;
  name: string;
  nameInitials: string;
  image: string | null;
  description: string | null;
  sessionModality: SessionModality;
  isMentor: boolean;
  /** Precio por duración, ordenado de menor a mayor duración. */
  pricing: { duration: number; price: string }[];
  /** Promedio público, o `null` si todavía no tiene calificaciones. */
  rating: number | null;
  reviews: number;
};

/**
 * Una hora de inicio (instante UTC en ISO), quiénes están libres y qué
 * duraciones (minutos) caben con cada uno.
 */
export type FreeSlot = { start: string; tutors: { id: string; durations: number[] }[] };

export type CourseSlots = { tutors: TutorOption[]; slots: FreeSlot[] };

/** Precios de las duraciones que caben. */
export function pricingThatFits<T extends { duration: number }>(
  pricing: T[],
  durations: number[]
): T[] {
  return pricing.filter((row) => durations.includes(row.duration));
}

/** Tutores libres a una hora, cada uno solo con los precios de lo que cabe. */
export function getTutorsForSlot(tutors: TutorOption[], slot: FreeSlot): TutorOption[] {
  return tutors.flatMap((tutor) => {
    const free = slot.tutors.find((t) => t.id === tutor.id);
    return free ? [{ ...tutor, pricing: pricingThatFits(tutor.pricing, free.durations) }] : [];
  });
}

/**
 * Duración del formulario tras cambiar de hora o de tutor: conserva la elegida
 * si aún cabe; si no, la única que haya o ninguna.
 */
export function resolveDuration(pricing: { duration: number }[], current: string): string {
  const options = pricing.map((row) => row.duration.toString());
  if (options.includes(current)) return current;
  return options.length === 1 ? options[0] : "";
}

export const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export type SlotDay<T> = {
  key: string;
  /** "Hoy", o el día de la semana abreviado. */
  label: string;
  dayOfMonth: number;
  slots: T[];
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Los `days` días desde hoy (Ecuador), cada uno con sus horarios, incluidos
 * los días sin ninguno: la tira de días los muestra desactivados.
 */
export function buildSlotDays<T extends { start: string }>(
  slots: T[],
  now: Date,
  days: number
): SlotDay<T>[] {
  const byKey = new Map<string, T[]>();
  for (const slot of slots) {
    const key = getAppDateKey(slot.start);
    byKey.set(key, [...(byKey.get(key) ?? []), slot]);
  }

  // Ecuador no tiene horario de verano: sumar 24 h siempre cae al día siguiente.
  return Array.from({ length: days }, (_, i) => {
    const instant = new Date(now.getTime() + i * MS_PER_DAY);
    const key = getAppDateKey(instant);
    return {
      key,
      label: i === 0 ? "Hoy" : WEEKDAY_SHORT[getAppDayOfWeek(instant)],
      dayOfMonth: Number(key.slice(8, 10)),
      slots: byKey.get(key) ?? [],
    };
  });
}

export type DayPeriod = "Mañana" | "Tarde" | "Noche";

export function getDayPeriod(appHour: number): DayPeriod {
  if (appHour < 12) return "Mañana";
  if (appHour < 18) return "Tarde";
  return "Noche";
}

/** Horarios de un día repartidos en mañana, tarde y noche; sin grupos vacíos. */
export function groupSlotsByPeriod<T extends { start: string }>(
  slots: T[]
): { period: DayPeriod; slots: T[] }[] {
  const order: DayPeriod[] = ["Mañana", "Tarde", "Noche"];
  return order
    .map((period) => ({
      period,
      slots: slots.filter((s) => getDayPeriod(getAppHour(s.start)) === period),
    }))
    .filter((group) => group.slots.length > 0);
}

/** "1 tutor", "3 tutores". */
export function formatTutorCount(count: number): string {
  return count === 1 ? "1 tutor" : `${count} tutores`;
}

/** "4,8" — promedio con un decimal y coma decimal. */
export function formatRating(rating: number): string {
  return rating.toFixed(1).replace(".", ",");
}

/** "1 h", "1,5 h", "45 min". */
export function formatDurationShort(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toString().replace(".", ",")} h`;
}
