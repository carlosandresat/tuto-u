"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import {
  sessionResponseNotificationEmail,
  sessionCancelNotificationEmail,
} from "@/lib/mail";
import { SessionIdSchema } from "@/schemas";

/**
 * Respuesta de las acciones del ciclo de vida de una sesión. No lanzan: el
 * diálogo muestra `error` en un toast y solo recarga con `success`.
 */
export type SessionActionResult = { success: string } | { error: string };

const UNAUTHORIZED_ERROR = "Debes iniciar sesión para realizar esta acción.";
const INVALID_SESSION_ERROR = "Sesión inválida.";
const NOT_FOUND_ERROR = "Sesión no encontrada.";
const UNAVAILABLE_ERROR = "La sesión ya no está disponible para esta acción.";

const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Cancelar. El estudiante puede cancelar una solicitud (`requested`) o una
 * sesión aceptada; el tutor, solo una aceptada. En ambos casos la sesión debe
 * ser futura. `rejected` y `canceled` son finales (D6).
 *
 * La escritura es un `updateMany` condicionado al estado y a la fecha: si
 * otra pestaña cambió la sesión entre la lectura y la escritura, no se toca
 * ninguna fila y se devuelve un error.
 */
export const cancelSession = async (
  sessionId: number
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
        tutor: { select: { firstname: true, lastname: true, email: true } },
        student: { select: { firstname: true, lastname: true, email: true } },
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
      data: { status: "canceled" },
    });

    if (count === 0) {
      return { error: UNAVAILABLE_ERROR };
    }

    const recipient = isStudent ? existingSession.tutor : existingSession.student;
    const mail = await sessionCancelNotificationEmail(
      recipient.email || "",
      `${recipient.firstname} ${recipient.lastname}`,
      new Date()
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

  revalidatePath("/home");
  return { success: "La sesión fue cancelada." };
};

/**
 * Aceptar o rechazar: solo el tutor, solo desde `requested` y con al menos
 * una hora de anticipación (la misma regla que muestra la tarjeta).
 */
const respondToSession = async (
  sessionId: number,
  response: "accepted" | "rejected"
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
        tutor: { select: { firstname: true } },
        student: { select: { firstname: true, lastname: true, email: true } },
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

    const { count } = await db.individualSession.updateMany({
      where: {
        id,
        tutorId: currentUserId,
        status: "requested",
        sessionDateTime: { gt: new Date(Date.now() + ONE_HOUR_MS) },
      },
      data: { status: response },
    });

    if (count === 0) {
      return { error: UNAVAILABLE_ERROR };
    }

    const mail = await sessionResponseNotificationEmail(
      existingSession.student.email || "",
      existingSession.tutor.firstname || "",
      existingSession.topic,
      existingSession.sessionDateTime,
      `${existingSession.student.firstname} ${existingSession.student.lastname}`,
      response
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

  revalidatePath("/home");
  return {
    success:
      response === "accepted" ? "La sesión fue aceptada." : "La sesión fue rechazada.",
  };
};

export const acceptSession = async (
  sessionId: number
): Promise<SessionActionResult> => respondToSession(sessionId, "accepted");

export const rejectSession = async (
  sessionId: number
): Promise<SessionActionResult> => respondToSession(sessionId, "rejected");

export const rateSession = async (
  sessionId: number,
  role: string,
  rate: number,
  comment: string | undefined
): Promise<string> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("You must be signed in to perform this action");
  }
  const currentUserId = session.user.id;
  const existingSession = await db.individualSession.findUnique({
    where: {
      id: sessionId},
  });

  if (!existingSession) {
    throw new Error ("Sesión no encontrada");
  }

  if (
    existingSession.studentId !== currentUserId &&
    existingSession.tutorId !== currentUserId
  ){
    throw new Error ("No tienes permiso para calificar esta sesión")
  }
  try {
    if (existingSession.studentId === currentUserId) {
      await db.individualSession.update({
        where: {
          id: sessionId,
        },
        data: {
          studentRating: rate,
          studentComment: comment,
        },
      });
    }
    if (existingSession.tutorId === currentUserId) {
      await db.individualSession.update({
        where: {
          id: sessionId,
        },
        data: {
          tutorRating: rate,
          tutorComment: comment,
        },
      });
    }
    const achievementExists = await db.userAchievement.findFirst({
      where: {
        userId: session.user.id,
        achievementId: 11,
      },
    });

    // If it's the first time, add an achievement
    if (!achievementExists) {
      await db.userAchievement.create({
        data: {
          userId: session.user.id,
          achievementId: 11,
        },
      });
    }
    return `Session has been successfully rated.`;
  } catch (error) {
    console.error("Failed to rate the session:", error);
    throw new Error(
      "Unable to rate the session. Please make sure the session ID is correct."
    );
  }
};

export const reportSession = async (
  sessionId: number,
  description: string
): Promise<string> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("You must be signed in to perform this action");
  }
  const currentUserId = session.user.id;
  const existingSession = await db.individualSession.findUnique({
    where: {
      id: sessionId    },
  });

  if (!existingSession) {
    throw new Error ("Sesión no encontrada")
  }

  if (
    existingSession.studentId !== currentUserId &&
    existingSession.tutorId !== currentUserId
  ){
    throw new Error ("No tienes permiso para reportar esta sesión")
  }
  try {
    // Update the session with a zero rating and a REPORTED SESSION comment based on the user's role
    const updatedSessionData =
      currentUserId === existingSession.studentId
        ? {
            studentRating: 0,
            studentComment: "REPORTED SESSION",
          }
        : {
            tutorRating: 0,
            tutorComment: "REPORTED SESSION",
          };

    await db.individualSession.update({
      where: {
        id: sessionId,
      },
      data: updatedSessionData,
    });

    // Create a new report entry
    await db.sessionReport.create({
      data: {
        sessionId: sessionId,
        reporterId: session.user.id,
        description: description,
      },
    });

    return `Session has been successfully reported and the related report has been recorded.`;
  } catch (error) {
    console.error("Failed to report the session:", error);
    throw new Error(
      "Unable to report the session. Please make sure the session ID is correct."
    );
  }
};
