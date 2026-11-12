import { db } from "@/lib/db";
import type { WeeklySlot } from "@/lib/app-time";

/**
 * Bloques semanales UTC que cubren una hora de inicio.
 *
 * El tutor declara bloques de 2 h: una fila `{ dayOfWeek, timeSlot }` cubre
 * `timeSlot` y la hora siguiente. Por eso una sesión que empieza a la hora H
 * cae dentro de lo declarado si existe la fila de H o la de H-1 (con paso de
 * día a medianoche). Es la regla de `getAvailableTutors`.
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
