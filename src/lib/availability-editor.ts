/**
 * Lógica del formulario de disponibilidad: qué franjas hay, qué opciones son
 * válidas y cómo queda la semana tras cada cambio.
 *
 * Archivo puro, sin React. Todo está en hora de Ecuador; solo `slotsToWeek` y
 * `weekToSlots` tocan el formato guardado (una fila UTC por hora).
 */
import {
  appSlotToUtcSlot,
  formatAppHour,
  utcSlotToAppSlot,
  type WeeklySlot,
} from "@/lib/app-time";
import { AVAILABILITY_HOURS, isOfferedAvailabilitySlot } from "@/lib/booking-rules";
import { hoursToRanges, rangeToHours, type HourRange } from "@/lib/hour-ranges";
import { formatDurationShort } from "@/lib/slot-groups";

/** Días en el orden en que se muestran; `dayOfWeek` es 0 = domingo. */
export const WEEK_DAYS = [
  { dayOfWeek: 1, name: "Lunes", short: "Lun" },
  { dayOfWeek: 2, name: "Martes", short: "Mar" },
  { dayOfWeek: 3, name: "Miércoles", short: "Mié" },
  { dayOfWeek: 4, name: "Jueves", short: "Jue" },
  { dayOfWeek: 5, name: "Viernes", short: "Vie" },
  { dayOfWeek: 6, name: "Sábado", short: "Sáb" },
  { dayOfWeek: 0, name: "Domingo", short: "Dom" },
];

/** Horas declaradas de cada día, en el orden de `WEEK_DAYS`, ordenadas y sin repetir. */
export type WeekHours = number[][];

/** Lo que se está editando. */
export type AvailabilityDraft = {
  week: WeekHours;
  /** Horas que tenía cada día al apagarlo, para devolverlas si se enciende de nuevo. */
  turnedOff: (number[] | null)[];
};

/** Resultado de editar una franja: dónde quedó y si se unió con otra. */
export type RangeEdit = { draft: AvailabilityDraft; range: HourRange; merged: boolean };

// Duraciones que propone "Añadir franja", en horas: 2 si caben, si no 1.
const PROPOSED_SIZES = [2, 1];
// "Añadir franja" sigue a la última del día solo hasta esta hora.
const LAST_PROPOSED_START = 20;
const FIRST_HOUR = Math.min(...AVAILABILITY_HOURS);
const DAY_END = Math.max(...AVAILABILITY_HOURS) + 1;
/** Franja de un día que se enciende sin horas anteriores. */
const DEFAULT_RANGE: HourRange = { from: FIRST_HOUR, to: FIRST_HOUR + 2 };

/**
 * Filas UTC guardadas → semana en Ecuador. Omite las que están fuera de las
 * horas que ofrece el formulario: no se podrían quitar y el servidor las
 * rechaza. Así, el siguiente guardado las borra.
 */
export function slotsToWeek(slots: WeeklySlot[]): WeekHours {
  const appSlots = slots.filter(isOfferedAvailabilitySlot).map(utcSlotToAppSlot);
  return WEEK_DAYS.map(({ dayOfWeek }) =>
    appSlots
      .filter((slot) => slot.dayOfWeek === dayOfWeek)
      .map((slot) => slot.timeSlot)
      .sort((a, b) => a - b)
  );
}

/** Semana en Ecuador → filas UTC para guardar, una por hora. */
export function weekToSlots(week: WeekHours): WeeklySlot[] {
  return WEEK_DAYS.flatMap(({ dayOfWeek }, day) =>
    week[day].map((timeSlot) => appSlotToUtcSlot({ dayOfWeek, timeSlot }))
  );
}

export function isSameWeek(a: WeekHours, b: WeekHours): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** "18 h por semana, en 4 días". */
export function summarizeWeek(week: WeekHours): string {
  const hours = week.reduce((total, day) => total + day.length, 0);
  const days = week.filter((day) => day.length > 0).length;
  if (days === 0) return "0 h por semana";
  return `${hours} h por semana, en ${days} ${days === 1 ? "día" : "días"}`;
}

export function createDraft(week: WeekHours): AvailabilityDraft {
  return { week, turnedOff: week.map(() => null) };
}

/** Único camino para cambiar un día: ordena, quita repetidas y olvida lo apagado antes. */
function withDay(
  { week, turnedOff }: AvailabilityDraft,
  day: number,
  hours: number[],
  remembered: number[] | null = null
): AvailabilityDraft {
  return {
    week: week.map((current, i) =>
      i === day ? Array.from(new Set(hours)).sort((a, b) => a - b) : current
    ),
    turnedOff: turnedOff.map((current, i) => (i === day ? remembered : current)),
  };
}

/** Apaga el día, o lo enciende con las horas que tenía o con una franja propuesta. */
export function toggleDay(draft: AvailabilityDraft, day: number): AvailabilityDraft {
  const hours = draft.week[day];
  if (hours.length > 0) return withDay(draft, day, [], hours);
  return withDay(draft, day, draft.turnedOff[day] ?? rangeToHours(DEFAULT_RANGE));
}

/**
 * Franja libre para "Añadir franja", o `null` si el día está lleno. Prefiere
 * 2 h después de la última y sin tocar otra; si no hay, la primera que quepa.
 */
export function proposeRange(hours: number[]): HourRange | null {
  const lastHour = hours.at(-1) ?? FIRST_HOUR - 1;
  const taken = new Set(hours);

  for (const size of PROPOSED_SIZES) {
    const starts = AVAILABILITY_HOURS.filter(
      (start) =>
        start + size <= DAY_END &&
        // Incluye la hora anterior y la siguiente, para no tocar otra franja.
        rangeToHours({ from: start - 1, to: start + size + 1 }).every((hour) => !taken.has(hour))
    );
    const from =
      starts.find((start) => start > lastHour && start <= LAST_PROPOSED_START) ?? starts.at(0);
    if (from !== undefined) return { from, to: from + size };
  }

  // Solo quedan horas pegadas a otra franja: se añadirá a ella.
  const free = AVAILABILITY_HOURS.find((hour) => !taken.has(hour));
  return free === undefined ? null : { from: free, to: free + 1 };
}

const isInside = (hour: number, { from, to }: HourRange) => from <= hour && hour < to;

/** Cambia la franja `current` (o añade una, si es `null`) por `next`, y une las que se tocan. */
function replaceRange(
  draft: AvailabilityDraft,
  day: number,
  current: HourRange | null,
  next: HourRange
): RangeEdit {
  const hours = draft.week[day];
  const others = current ? hours.filter((hour) => !isInside(hour, current)) : hours;
  const updated = withDay(draft, day, [...others, ...rangeToHours(next)]);
  const ranges = hoursToRanges(updated.week[day]);
  return {
    draft: updated,
    range: ranges.find((range) => isInside(next.from, range)) ?? next,
    merged: ranges.length < hoursToRanges(others).length + 1,
  };
}

/** Añade la franja propuesta; `null` si el día está lleno. */
export function addRange(draft: AvailabilityDraft, day: number): RangeEdit | null {
  const proposed = proposeRange(draft.week[day]);
  return proposed && replaceRange(draft, day, null, proposed);
}

export function removeRange(
  draft: AvailabilityDraft,
  day: number,
  range: HourRange
): AvailabilityDraft {
  return withDay(
    draft,
    day,
    draft.week[day].filter((hour) => !isInside(hour, range))
  );
}

/** Hueco del día en el que se puede mover la franja: entre la anterior y la siguiente. */
function gapAround(hours: number[], range: HourRange): HourRange {
  return {
    from: (hours.filter((hour) => hour < range.from).at(-1) ?? FIRST_HOUR - 1) + 1,
    to: hours.find((hour) => hour >= range.to) ?? DAY_END,
  };
}

/** Horas que ofrece "Desde": ninguna pisa otra franja. */
export function getStartOptions(hours: number[], range: HourRange): number[] {
  return rangeToHours(gapAround(hours, range));
}

/** Horas que ofrece "Hasta": después del inicio y sin pisar la franja siguiente. */
export function getEndOptions(hours: number[], range: HourRange): number[] {
  const { to } = gapAround(hours, range);
  return rangeToHours({ from: range.from + 1, to: to + 1 });
}

/** Cambia el inicio. Si deja atrás el final, la franja se mueve con su duración. */
export function changeRangeStart(
  draft: AvailabilityDraft,
  day: number,
  range: HourRange,
  from: number
): RangeEdit {
  const limit = gapAround(draft.week[day], range).to;
  const to = from < range.to ? range.to : Math.min(limit, from + range.to - range.from);
  return replaceRange(draft, day, range, { from, to });
}

export function changeRangeEnd(
  draft: AvailabilityDraft,
  day: number,
  range: HourRange,
  to: number
): RangeEdit {
  return replaceRange(draft, day, range, { from: range.from, to });
}

/** Reemplaza las horas de los días `targets` por las del día `source`. */
export function copyDay(
  draft: AvailabilityDraft,
  source: number,
  targets: number[]
): AvailabilityDraft {
  return targets.reduce((copied, day) => withDay(copied, day, draft.week[source]), draft);
}

/** "16:00 a 20:00", para usar dentro de una frase. */
export function describeRange({ from, to }: HourRange): string {
  return `${formatAppHour(from)} a ${formatAppHour(to)}`;
}

/** "a", "a y b", "a, b y c". */
export function joinWords(words: string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} y ${words.at(-1)}`;
}

/** "Mar, Mié y Dom", en el orden de la semana. */
export function describeDays(days: number[]): string {
  return joinWords([...days].sort((a, b) => a - b).map((day) => WEEK_DAYS[day].short));
}

/**
 * Aviso para una franja en la que no cabe ni la tutoría más corta del tutor
 * (`pricedDurations`, en minutos). `null` si cabe o si aún no tiene precios.
 */
export function getShortRangeHint(range: HourRange, pricedDurations: number[]): string | null {
  if (pricedDurations.length === 0) return null;
  const shortest = Math.min(...pricedDurations);
  if ((range.to - range.from) * 60 >= shortest) return null;
  return `Los estudiantes no verán esta franja al reservar: tu tutoría más corta dura ${formatDurationShort(shortest)}.`;
}
