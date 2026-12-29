"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import {
  sessionResponseNotificationEmail,
  sessionCancelNotificationEmail,
} from "@/lib/mail";
import { notifyAdminsOfNewReport } from "@/lib/report-mail";
import { hasAgendaConflict, withAcceptanceLocks } from "@/lib/open-session-agenda";
import { buildSessionIcs, sessionIcsFilename } from "@/lib/ics";
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";
import {
  getEndedCutoff,
  getRatingWindowStart,
  getResponseCutoff,
  hasSessionEnded,
} from "@/lib/session-status";
import { CancelReasonSchema } from "@/schemas/cancel-session";
import {
  AcceptInPersonSchema,
  AcceptOnlineSchema,
  RateSessionActionSchema,
  SessionIdSchema,
  SessionReportSchema,
} from "@/schemas";

/**
 * Respuesta de las acciones del ciclo de vida de una sesión. No lanzan: el
 * formulario muestra `error` y solo se cierra con `success`.
 */
export type SessionActionResult = { success: string } | { error: string };

const UNAUTHORIZED_ERROR = "Debes iniciar sesión para realizar esta acción.";
const INVALID_SESSION_ERROR = "Sesión inválida.";
const NOT_FOUND_ERROR = "Sesión no encontrada.";
const UNAVAILABLE_ERROR = "La sesión ya no está disponible para esta acción.";
const TUTOR_CONFLICT_ERROR =
  "Ya tienes otra tutoría que se cruza con este horario. Libera esa hora o rechaza esta solicitud.";
// Sin decir por qué: el tutor no tiene que saber qué otras tutorías toma el estudiante.
const STUDENT_CONFLICT_ERROR =
  "El estudiante ya no está disponible a esa hora. Puedes rechazar la solicitud.";

const RATING_WINDOW_ERROR = `Solo puedes calificar o reportar una tutoría durante los ${RATING_PROMPT_DAYS} días siguientes.`;

/**
 * Las dos pantallas que muestran estas sesiones. Al llamar a `revalidatePath`, la
 * respuesta de la acción ya trae actualizada la página que la persona tiene abierta.
 */
const revalidateSessionPages = () => {
  revalidatePath("/home");
  revalidatePath("/home/history");
};

/**
 * Cancelar. El estudiante puede cancelar una solicitud (`requested`) o una
 * sesión aceptada; el tutor, solo una aceptada. En ambos casos la sesión debe
 * ser futura. `rejected` y `canceled` son finales (D6). Una solicitud sin
 * respuesta todavía se puede cancelar hasta su hora de inicio, aunque la tarjeta
 * ya no lo ofrezca.
 *
 * La escritura es un `updateMany` condicionado al estado y a la fecha: si
 * otra pestaña cambió la sesión entre la lectura y la escritura, no se toca
 * ninguna fila y se devuelve un error.
 *
 * `reason` es opcional: se guarda y lo ve la otra persona, en su correo y en la
 * tarjeta. No se guarda quién canceló.
 */
export const cancelSession = async (
  sessionId: number,
  reason?: string
): Promise<SessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = SessionIdSchema.safeParse(sessionId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }
  const id = parsedId.data;

  const parsedReason = CancelReasonSchema.safeParse(reason);
  if (!parsedReason.success) {
    return { error: firstIssue(parsedReason.error) };
  }
  const cancelReason = parsedReason.data;

  try {
    const existingSession = await db.individualSession.findUnique({
      where: { id },
      include: {
        tutor: { select: { firstname: true, lastname: true, email: true } },
        student: { select: { firstname: true, lastname: true, email: true } },
        course: { select: { name: true } },
      },
    });

    if (!existingSession) {
      return { error: NOT_FOUND_ERROR };
    }

    const isStudent = existingSession.studentId === currentUserId;
    const isTutor = existingSession.tutorId === currentUserId;
    if (!isStudent && !isTutor) {
      return { error: "No tienes permiso de cancelar esta sesión." };
    }

    const { count } = await db.individualSession.updateMany({
      where: {
        id,
        ...(isStudent
          ? { studentId: currentUserId, status: { in: ["requested", "accepted"] } }
          : { tutorId: currentUserId, status: "accepted" }),
        sessionDateTime: { gt: new Date() },
      },
      data: { status: "canceled", cancelReason },
    });

    if (count === 0) {
      return { error: UNAVAILABLE_ERROR };
    }

    const recipient = isStudent ? existingSession.tutor : existingSession.student;
    const canceller = isStudent ? existingSession.student : existingSession.tutor;
    const mail = await sessionCancelNotificationEmail(
      recipient.email || "",
      `${recipient.firstname} ${recipient.lastname}`,
      existingSession.sessionDateTime,
      {
        courseName: existingSession.course.name,
        canceledBy: `${canceller.firstname} ${canceller.lastname}`,
        reason: cancelReason,
      }
    );
    if (!mail.ok) {
      console.error("[sessions] No se pudo avisar la cancelación", {
        sessionId: id,
        error: mail.error,
      });
    }
  } catch (error) {
    console.error("Failed to cancel the session:", error);
    return { error: "No se pudo cancelar la sesión. Inténtalo de nuevo." };
  }

  revalidateSessionPages();
  return { success: "La sesión fue cancelada." };
};

/**
 * Aceptar o rechazar: solo el tutor, solo desde `requested` y con más de
 * una hora de anticipación (`getResponseCutoff`, la misma regla que muestra la tarjeta). Al
 * aceptar, el tutor confirma el lugar (presencial) o pega el enlace de la
 * videollamada (online); `details` llega del cliente y se valida aquí.
 */
const respondToSession = async (
  sessionId: number,
  response: "accepted" | "rejected",
  details?: unknown
): Promise<SessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = SessionIdSchema.safeParse(sessionId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }
  const id = parsedId.data;

  try {
    const existingSession = await db.individualSession.findUnique({
      where: { id },
      include: {
        tutor: { select: { firstname: true, lastname: true } },
        student: { select: { firstname: true, lastname: true, email: true } },
        course: { select: { name: true } },
      },
    });

    if (!existingSession) {
      return { error: NOT_FOUND_ERROR };
    }

    if (existingSession.tutorId !== currentUserId) {
      return {
        error:
          response === "accepted"
            ? "No tienes permiso de aceptar esta sesión."
            : "No tienes permiso para rechazar esta sesión.",
      };
    }

    let acceptedDetails: { place: string } | { meetingUrl: string } | null = null;
    if (response === "accepted") {
      const parsedDetails = existingSession.online
        ? AcceptOnlineSchema.safeParse(details)
        : AcceptInPersonSchema.safeParse(details);
      if (!parsedDetails.success) {
        return { error: firstIssue(parsedDetails.error) };
      }
      acceptedDetails = parsedDetails.data;
    }

    const saveResponse = (client: Prisma.TransactionClient) =>
      client.individualSession.updateMany({
        where: {
          id,
          tutorId: currentUserId,
          status: "requested",
          sessionDateTime: { gt: getResponseCutoff() },
        },
        data: { status: response, ...acceptedDetails },
      });

    // Nadie puede estar en dos tutorías a la vez, ni como tutor ni como estudiante.
    // La solicitud misma no cuenta: si otro envío ya la aceptó, el `updateMany` no
    // toca ninguna fila y la respuesta es que ya no está disponible. Comprobar y
    // escribir van juntos bajo los candados, para que dos aceptaciones simultáneas, o
    // una aceptación y una inscripción, no se crucen. Rechazar no ocupa la agenda, así
    // que no los necesita.
    const saved =
      response === "accepted"
        ? await withAcceptanceLocks(currentUserId, existingSession.studentId, async (tx) => {
            const isBusy = (userId: string) =>
              hasAgendaConflict(
                tx,
                userId,
                existingSession.sessionDateTime,
                existingSession.duration,
                id
              );
            if (await isBusy(currentUserId)) return { error: TUTOR_CONFLICT_ERROR };
            if (await isBusy(existingSession.studentId)) return { error: STUDENT_CONFLICT_ERROR };
            return saveResponse(tx);
          })
        : await saveResponse(db);

    if ("error" in saved) {
      return saved;
    }

    if (saved.count === 0) {
      return { error: UNAVAILABLE_ERROR };
    }

    // Al aceptar, el correo que ya se envía lleva el evento para el calendario:
    // ningún correo adicional.
    const calendarAttachment =
      response === "accepted"
        ? {
            filename: sessionIcsFilename(id),
            content: buildSessionIcs({
              sessionId: id,
              start: existingSession.sessionDateTime,
              durationMinutes: existingSession.duration,
              courseName: existingSession.course.name,
              withName: `${existingSession.tutor.firstname} ${existingSession.tutor.lastname}`,
              topic: existingSession.topic,
              online: existingSession.online,
              place:
                acceptedDetails && "place" in acceptedDetails
                  ? acceptedDetails.place
                  : existingSession.place,
              meetingUrl:
                acceptedDetails && "meetingUrl" in acceptedDetails
                  ? acceptedDetails.meetingUrl
                  : null,
            }),
          }
        : null;

    const mail = await sessionResponseNotificationEmail(
      existingSession.student.email || "",
      existingSession.tutor.firstname || "",
      existingSession.topic,
      existingSession.sessionDateTime,
      `${existingSession.student.firstname} ${existingSession.student.lastname}`,
      response,
      acceptedDetails ?? {},
      calendarAttachment ? [calendarAttachment] : []
    );
    if (!mail.ok) {
      console.error("[sessions] No se pudo avisar la respuesta del tutor", {
        sessionId: id,
        response,
        error: mail.error,
      });
    }
  } catch (error) {
    console.error(`Failed to set the session to ${response}:`, error);
    return {
      error:
        response === "accepted"
          ? "No se pudo aceptar la sesión. Inténtalo de nuevo."
          : "No se pudo rechazar la sesión. Inténtalo de nuevo.",
    };
  }

  revalidateSessionPages();
  return {
    success:
      response === "accepted" ? "La sesión fue aceptada." : "La sesión fue rechazada.",
  };
};

export const acceptSession = async (
  sessionId: number,
  details: { place?: string; meetingUrl?: string }
): Promise<SessionActionResult> => respondToSession(sessionId, "accepted", details);

export const rejectSession = async (
  sessionId: number
): Promise<SessionActionResult> => respondToSession(sessionId, "rejected");

const firstIssue = (error: { issues: { message: string }[] }) =>
  error.issues[0]?.message ?? "Datos inválidos.";

/**
 * Calificar. Solo una sesión aceptada que ya terminó, durante los
 * `RATING_PROMPT_DAYS` días siguientes a su inicio, y una sola vez por parte (D6):
 * la condición `<rol>Rating: null` va en el mismo `updateMany`, así que un doble
 * envío o un reporte simultáneo (nota 0) no la pisan. El inicio y la duración no
 * cambian después de aceptar: el fin se puede calcular con la fila leída.
 *
 * Quien ya reportó no califica. Se comprueba aparte de la nota porque un reporte
 * infundado la devuelve a `null`.
 *
 * El rol sale de la propia sesión, nunca del cliente.
 */
export const rateSession = async (
  sessionId: number,
  rate: number,
  comment: string | undefined
): Promise<SessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsed = RateSessionActionSchema.safeParse({ sessionId, rate, comment });
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }
  const { sessionId: id, rate: rating, comment: text } = parsed.data;

  try {
    const existingSession = await db.individualSession.findUnique({
      where: { id },
      select: {
        studentId: true,
        tutorId: true,
        status: true,
        sessionDateTime: true,
        duration: true,
        reports: { where: { reporterId: currentUserId }, select: { id: true }, take: 1 },
      },
    });

    if (!existingSession) {
      return { error: NOT_FOUND_ERROR };
    }

    const isStudent = existingSession.studentId === currentUserId;
    const isTutor = existingSession.tutorId === currentUserId;
    if (!isStudent && !isTutor) {
      return { error: "No tienes permiso para calificar esta sesión." };
    }

    if (existingSession.reports.length > 0) {
      return { error: "Reportaste esta tutoría, así que ya no puedes calificarla." };
    }

    const now = new Date();
    const windowStart = getRatingWindowStart(now);
    const { count } = await db.individualSession.updateMany({
      where: {
        id,
        status: "accepted",
        sessionDateTime: {
          lte: getEndedCutoff(existingSession.duration, now),
          gte: windowStart,
        },
        ...(isStudent
          ? { studentId: currentUserId, studentRating: null }
          : { tutorId: currentUserId, tutorRating: null }),
      },
      data: isStudent
        ? { studentRating: rating, studentComment: text }
        : { tutorRating: rating, tutorComment: text },
    });

    if (count === 0) {
      if (existingSession.sessionDateTime < windowStart) {
        return { error: RATING_WINDOW_ERROR };
      }
      if (
        existingSession.status === "accepted" &&
        !hasSessionEnded(existingSession.sessionDateTime, existingSession.duration, now)
      ) {
        return { error: "Podrás calificar la tutoría cuando termine." };
      }
      return { error: "Esta sesión ya fue calificada o no se puede calificar." };
    }
  } catch (error) {
    console.error("Failed to rate the session:", error);
    return { error: "No se pudo calificar la sesión. Inténtalo de nuevo." };
  }

  // El logro es un extra: si falla, la calificación ya quedó guardada.
  try {
    const achievementExists = await db.userAchievement.findFirst({
      where: { userId: currentUserId, achievementId: ACHIEVEMENT_IDS.FIRST_RATING },
    });
    if (!achievementExists) {
      await db.userAchievement.create({
        data: { userId: currentUserId, achievementId: ACHIEVEMENT_IDS.FIRST_RATING },
      });
    }
  } catch (error) {
    console.error("Failed to grant the rating achievement:", error);
  }

  revalidateSessionPages();
  return { success: "¡Gracias por calificar la tutoría!" };
};

/** Motivo de negocio para abortar la transacción del reporte. */
class ReportRejected extends Error {}

/**
 * Reportar. Solo una sesión aceptada que ya empezó, con el mismo plazo final que
 * calificar y una vez por parte. A quien no había calificado se le pone un 0 con
 * "REPORTED SESSION"; a quien sí, se le conservan la nota y el comentario. Una
 * sesión reportada no cuenta en el promedio público, salvo que un admin declare
 * infundado el reporte (D1, ver `src/data/ratings.ts`).
 *
 * La base no impide dos reportes de la misma persona, así que la transacción
 * bloquea antes la fila de la sesión: un segundo envío espera y ya ve el primero.
 */
export const reportSession = async (
  sessionId: number,
  description: string
): Promise<SessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = SessionIdSchema.safeParse(sessionId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }
  const id = parsedId.data;

  const parsed = SessionReportSchema.safeParse({ description });
  if (!parsed.success) {
    return { error: firstIssue(parsed.error) };
  }

  try {
    const existingSession = await db.individualSession.findUnique({
      where: { id },
      select: { studentId: true, tutorId: true, sessionDateTime: true },
    });

    if (!existingSession) {
      return { error: NOT_FOUND_ERROR };
    }

    const isStudent = existingSession.studentId === currentUserId;
    const isTutor = existingSession.tutorId === currentUserId;
    if (!isStudent && !isTutor) {
      return { error: "No tienes permiso para reportar esta sesión." };
    }

    const now = new Date();
    const windowStart = getRatingWindowStart(now);
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM individual_sessions WHERE id = ${id} FOR UPDATE`;

      const previousReport = await tx.sessionReport.findFirst({
        where: { sessionId: id, reporterId: currentUserId },
        select: { id: true },
      });
      if (previousReport) {
        throw new ReportRejected("Ya reportaste esta sesión.");
      }

      const reportable: Prisma.IndividualSessionWhereInput = {
        id,
        status: "accepted",
        sessionDateTime: { lt: now, gte: windowStart },
        ...(isStudent ? { studentId: currentUserId } : { tutorId: currentUserId }),
      };
      if ((await tx.individualSession.count({ where: reportable })) === 0) {
        throw new ReportRejected(
          existingSession.sessionDateTime < windowStart
            ? RATING_WINDOW_ERROR
            : "Solo puedes reportar una tutoría aceptada que ya empezó."
        );
      }

      // Con una nota ya puesta no toca ninguna fila, y así debe ser.
      await tx.individualSession.updateMany({
        where: {
          ...reportable,
          ...(isStudent ? { studentRating: null } : { tutorRating: null }),
        },
        data: isStudent
          ? { studentRating: 0, studentComment: "REPORTED SESSION" }
          : { tutorRating: 0, tutorComment: "REPORTED SESSION" },
      });

      await tx.sessionReport.create({
        data: {
          sessionId: id,
          reporterId: currentUserId,
          description: parsed.data.description,
        },
      });
    });
  } catch (error) {
    if (error instanceof ReportRejected) {
      return { error: error.message };
    }
    console.error("Failed to report the session:", error);
    return { error: "No se pudo reportar la sesión. Inténtalo de nuevo." };
  }

  const mail = await notifyAdminsOfNewReport();
  if (!mail.ok) {
    console.error("[sessions] No se pudo avisar el reporte a los administradores", {
      sessionId: id,
      error: mail.error,
    });
  }

  revalidateSessionPages();
  return { success: "Recibimos tu reporte." };
};
