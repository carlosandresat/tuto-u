"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import type { OpenSessionActionResult } from "@/actions/open-sessions";
import { auth } from "@/auth";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";
import { db } from "@/lib/db";
import { hasEnded } from "@/lib/open-session-rules";
import { notifyAdminsOfNewReport } from "@/lib/report-mail";
import { getRatingWindowStart } from "@/lib/session-status";
import { RateSessionSchema, SessionReportSchema } from "@/schemas";
import { OpenSessionIdSchema } from "@/schemas/open-sessions";

const UNAUTHORIZED_ERROR = "Debes iniciar sesión para realizar esta acción.";
const INVALID_SESSION_ERROR = "Tutoría inválida.";
const NOT_FOUND_ERROR = "No encontramos esa inscripción entre tus tutorías.";
const WINDOW_ERROR = `Solo puedes calificar o reportar una tutoría durante los ${RATING_PROMPT_DAYS} días siguientes.`;

/**
 * Bloquea una inscripción y la lee, si la persona es una de sus dos partes. Con la
 * fila bloqueada, dos envíos a la vez pasan uno detrás de otro y el segundo ya ve lo
 * que guardó el primero.
 *
 * El papel sale de la fila, nunca del cliente. `null` si no existe, es de otras
 * personas, el estudiante salió o la tutoría se canceló.
 */
const lockOwnParticipation = async (
  tx: Prisma.TransactionClient,
  participantId: number,
  userId: string
) => {
  await tx.$executeRaw`
    SELECT 1 FROM open_session_participants WHERE id = ${participantId} FOR UPDATE`;
  const row = await tx.openSessionParticipant.findFirst({
    where: {
      id: participantId,
      status: "joined",
      openSession: { status: "published" },
      OR: [{ studentId: userId }, { openSession: { tutorId: userId } }],
    },
    select: {
      studentId: true,
      studentRating: true,
      tutorRating: true,
      openSession: { select: { startsAt: true, duration: true } },
      reports: { where: { reporterId: userId }, select: { id: true }, take: 1 },
    },
  });
  if (!row) return null;

  const isStudent = row.studentId === userId;
  return {
    isStudent,
    startsAt: row.openSession.startsAt,
    duration: row.openSession.duration,
    hasRated: (isStudent ? row.studentRating : row.tutorRating) !== null,
    hasReported: row.reports.length > 0,
  };
};

const revalidateFeedback = () => {
  revalidatePath("/home");
  revalidatePath("/home/history");
};

/**
 * Calificar a la otra parte de una inscripción: el estudiante al tutor, o el tutor a
 * esa persona. Una vez, desde que la tutoría termina. Quien ya reportó no califica,
 * aunque su reporte se declare infundado.
 */
export const rateOpenSession = async (
  participantId: number,
  rate: number,
  comment: string | undefined
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = OpenSessionIdSchema.safeParse(participantId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }
  const id = parsedId.data;
  const parsed = RateSessionSchema.safeParse({ rate, comment });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  const { rate: rating, comment: text } = parsed.data;

  try {
    const error = await db.$transaction(async (tx) => {
      const participation = await lockOwnParticipation(tx, id, currentUserId);
      if (!participation) return NOT_FOUND_ERROR;

      const { isStudent, startsAt, duration, hasRated, hasReported } = participation;
      const now = new Date();
      if (hasReported) {
        return isStudent
          ? "Reportaste esta tutoría, así que ya no puedes calificarla."
          : "Reportaste a esta persona, así que ya no puedes calificarla.";
      }
      if (hasRated) {
        return isStudent ? "Ya calificaste esta tutoría." : "Ya calificaste a esta persona.";
      }
      if (startsAt < getRatingWindowStart(now)) return WINDOW_ERROR;
      if (!hasEnded(startsAt, duration, now)) {
        return "Podrás calificar cuando la tutoría termine.";
      }

      await tx.openSessionParticipant.update({
        where: { id },
        data: isStudent
          ? { studentRating: rating, studentComment: text }
          : { tutorRating: rating, tutorComment: text },
        select: { id: true },
      });
      return null;
    });
    if (error !== null) return { error };
  } catch (error) {
    console.error("[open-sessions] No se pudo calificar", { participantId: id, error });
    return { error: "No se pudo guardar la calificación. Inténtalo de nuevo." };
  }

  // El logro es un extra: si falla, la calificación ya quedó guardada.
  try {
    const firstRating = { userId: currentUserId, achievementId: ACHIEVEMENT_IDS.FIRST_RATING };
    if (!(await db.userAchievement.findFirst({ where: firstRating }))) {
      await db.userAchievement.create({ data: firstRating });
    }
  } catch (error) {
    console.error("[open-sessions] No se pudo otorgar el logro de calificar", error);
  }

  revalidateFeedback();
  return { success: "¡Gracias por calificar la tutoría!" };
};

/**
 * Reportar a la otra parte de una inscripción, desde que la tutoría empieza y aunque
 * ya se haya calificado. Una vez por persona. No toca la nota ni las demás
 * inscripciones de la sesión.
 */
export const reportOpenSession = async (
  participantId: number,
  description: string
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = OpenSessionIdSchema.safeParse(participantId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }
  const id = parsedId.data;
  const parsed = SessionReportSchema.safeParse({ description });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  try {
    const error = await db.$transaction(async (tx) => {
      const participation = await lockOwnParticipation(tx, id, currentUserId);
      if (!participation) return NOT_FOUND_ERROR;

      const { isStudent, startsAt, hasReported } = participation;
      const now = new Date();
      if (hasReported) {
        return isStudent ? "Ya reportaste esta tutoría." : "Ya reportaste a esta persona.";
      }
      if (startsAt < getRatingWindowStart(now)) return WINDOW_ERROR;
      if (startsAt > now) return "Podrás reportar cuando la tutoría empiece.";

      await tx.sessionReport.create({
        data: {
          openParticipantId: id,
          reporterId: currentUserId,
          description: parsed.data.description,
        },
        select: { id: true },
      });
      return null;
    });
    if (error !== null) return { error };
  } catch (error) {
    console.error("[open-sessions] No se pudo reportar", { participantId: id, error });
    return { error: "No se pudo enviar el reporte. Inténtalo de nuevo." };
  }

  const mail = await notifyAdminsOfNewReport();
  if (!mail.ok) {
    console.error("[open-sessions] No se pudo avisar el reporte a los administradores", {
      participantId: id,
      error: mail.error,
    });
  }

  revalidateFeedback();
  return { success: "Recibimos tu reporte." };
};
