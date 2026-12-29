"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isSuspended } from "@/lib/account-status";
import { db } from "@/lib/db";
import { isActiveMentor } from "@/lib/mentors";
import { hasAgendaConflict, withOpenSessionLocks } from "@/lib/open-session-agenda";
import { sendOpenSessionCanceledEmails, sendOpenSessionJoinedEmail } from "@/lib/open-session-mail";
import {
  JOIN_DEADLINE_HOURS,
  JOIN_LIMIT,
  JOIN_LIMIT_WINDOW_HOURS,
  getJoinCutoff,
  getJoinLimitWindowStart,
} from "@/lib/open-session-rules";
import { allowsSessionMode } from "@/lib/session-modality";
import { overlapsBusy } from "@/lib/tutor-availability";
import { withTutorScheduleLock } from "@/lib/tutor-schedule-lock";
import {
  CancelOpenSessionSchema,
  OpenSessionIdSchema,
  PublishOpenSessionSchema,
  type PublishOpenSessionValues,
} from "@/schemas/open-sessions";

/** No lanzan: el componente muestra `error` en un toast. */
export type OpenSessionActionResult = { success: string } | { error: string };

const UNAUTHORIZED_ERROR = "Debes iniciar sesión para realizar esta acción.";
const INVALID_SESSION_ERROR = "Tutoría inválida.";
const UNAVAILABLE_ERROR = "Esta tutoría abierta ya no está disponible.";
const INACTIVE_ACCOUNT_ERROR = "Tu cuenta no puede usar las tutorías abiertas en este momento.";

const ACCOUNT_STATUS = { deletedAt: true, suspendedAt: true, suspendedUntil: true } as const;

const isActiveAccount = (
  user: { deletedAt: Date | null; suspendedAt: Date | null; suspendedUntil: Date | null },
  now: Date
) => user.deletedAt === null && !isSuspended(user, now);

const revalidateOpenSessions = () => {
  revalidatePath("/home");
  revalidatePath("/home/open-sessions");
};

/**
 * Publicar. El tutor elige la hora a propósito, así que no tiene que estar en su
 * horario semanal; sí debe quedar libre de otras tutorías. Ocupa su agenda desde
 * que se publica, aunque nadie se una.
 */
export const publishOpenSession = async (
  values: PublishOpenSessionValues
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsed = PublishOpenSessionSchema.safeParse(values);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  const data = parsed.data;
  const { courseId, duration } = data;
  const startsAt = new Date(data.startsAt);

  let pendingRequests: number;
  try {
    // Antes del candado porque no usa su transacción.
    const isMentor = await isActiveMentor(currentUserId);

    const result = await withOpenSessionLocks(currentUserId, currentUserId, async (tx) => {
      const tutorCourse = await tx.tutorCourse.findUnique({
        where: { tutorId_courseId: { tutorId: currentUserId, courseId } },
        select: {
          course: { select: { isLeveling: true } },
          tutor: { select: { sessionModality: true, ...ACCOUNT_STATUS } },
        },
      });
      // Una cuenta eliminada ya no da ninguna materia.
      if (!tutorCourse) {
        return { error: "Solo puedes publicar tutorías de las materias que das." };
      }
      if (!isActiveAccount(tutorCourse.tutor, new Date())) {
        return { error: INACTIVE_ACCOUNT_ERROR };
      }
      if (!allowsSessionMode(tutorCourse.tutor.sessionModality, data.online)) {
        return {
          error: `En tu perfil indicaste que solo das tutorías ${
            data.online ? "presenciales" : "online"
          }. Cambia tu modalidad para publicar esta.`,
        };
      }
      if (await hasAgendaConflict(tx, currentUserId, startsAt, duration)) {
        return { error: "Ya tienes otra tutoría que se cruza con ese horario." };
      }

      await tx.openSession.create({
        data: {
          tutorId: currentUserId,
          courseId,
          startsAt,
          duration,
          // Un mentor activo no cobra en nivelación, venga lo que venga del cliente.
          price: isMentor && tutorCourse.course.isLeveling ? 0 : data.price,
          capacity: data.capacity,
          topic: data.topic,
          online: data.online,
          place: data.online ? null : data.place,
          meetingUrl: data.online ? data.meetingUrl : null,
        },
        select: { id: true },
      });

      // No se rechazan: el tutor decide si las rechaza o cancela esta.
      const requests = await tx.individualSession.findMany({
        where: {
          tutorId: currentUserId,
          status: "requested",
          sessionDateTime: { gt: new Date() },
        },
        select: { sessionDateTime: true, duration: true },
      });
      return {
        pendingRequests: requests.filter((request) =>
          overlapsBusy(startsAt, duration, [
            { start: request.sessionDateTime, duration: request.duration },
          ])
        ).length,
      };
    });

    if (result.error !== undefined) return { error: result.error };
    pendingRequests = result.pendingRequests;
  } catch (error) {
    console.error("[open-sessions] No se pudo publicar", error);
    return { error: "No se pudo publicar la tutoría. Inténtalo de nuevo." };
  }

  revalidateOpenSessions();
  if (pendingRequests === 0) {
    return { success: "Ya la pueden ver los estudiantes." };
  }
  return {
    success: `${
      pendingRequests === 1
        ? "Tienes 1 solicitud individual que se cruza con ella y no podrás aceptarla"
        : `Tienes ${pendingRequests} solicitudes individuales que se cruzan con ella y no podrás aceptarlas`
    } mientras siga publicada.`,
  };
};

/**
 * Unirse: entra al instante, sin aprobación. El conteo del cupo y del límite
 * diario va en la misma transacción que la escritura, bajo los dos candados.
 *
 * El límite cuenta filas, y cada sesión tiene una sola por persona: salir no lo
 * devuelve, y volver a la misma sesión no gasta otra unión pero exige que quede
 * alguna. Así nadie obtiene más de `JOIN_LIMIT` contactos nuevos por día.
 */
export const joinOpenSession = async (
  openSessionId: number
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = OpenSessionIdSchema.safeParse(openSessionId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }
  const id = parsedId.data;

  let joined;
  try {
    // Solo para saber qué candado tomar: el tutor de una sesión no cambia.
    const target = await db.openSession.findUnique({ where: { id }, select: { tutorId: true } });
    if (!target) {
      return { error: UNAVAILABLE_ERROR };
    }
    if (target.tutorId === currentUserId) {
      return { error: "No puedes unirte a tu propia tutoría." };
    }

    const result = await withOpenSessionLocks(currentUserId, target.tutorId, async (tx) => {
      const now = new Date();
      const openSession = await tx.openSession.findUniqueOrThrow({
        where: { id },
        include: {
          course: { select: { name: true } },
          tutor: { select: { firstname: true, lastname: true, ...ACCOUNT_STATUS } },
        },
      });
      const student = await tx.user.findUniqueOrThrow({
        where: { id: currentUserId },
        select: { firstname: true, lastname: true, email: true, ...ACCOUNT_STATUS },
      });

      if (!isActiveAccount(student, now)) {
        return { error: INACTIVE_ACCOUNT_ERROR };
      }
      if (openSession.status !== "published" || !isActiveAccount(openSession.tutor, now)) {
        return { error: UNAVAILABLE_ERROR };
      }

      const participation = await tx.openSessionParticipant.findUnique({
        where: { openSessionId_studentId: { openSessionId: id, studentId: currentUserId } },
        select: { status: true, joinedAt: true },
      });
      if (participation?.status === "joined") {
        return { error: "Ya estás en esta tutoría." };
      }
      if (openSession.startsAt <= getJoinCutoff(now)) {
        return { error: `La inscripción cerró ${JOIN_DEADLINE_HOURS} horas antes del inicio.` };
      }
      const joinedCount = await tx.openSessionParticipant.count({
        where: { openSessionId: id, status: "joined" },
      });
      if (joinedCount >= openSession.capacity) {
        return { error: "Ya no quedan cupos." };
      }

      // Cuenta también aquellas de las que ya salió.
      const windowStart = getJoinLimitWindowStart(now);
      const recentJoins = await tx.openSessionParticipant.count({
        where: { studentId: currentUserId, joinedAt: { gt: windowStart } },
      });
      if (recentJoins >= JOIN_LIMIT) {
        return {
          error: `Puedes unirte a ${JOIN_LIMIT} tutorías abiertas cada ${JOIN_LIMIT_WINDOW_HOURS} horas, contando las que dejaste. Inténtalo más tarde.`,
        };
      }
      if (await hasAgendaConflict(tx, currentUserId, openSession.startsAt, openSession.duration)) {
        return { error: "Ya tienes otra tutoría que se cruza con ese horario." };
      }

      await tx.openSessionParticipant.upsert({
        where: { openSessionId_studentId: { openSessionId: id, studentId: currentUserId } },
        create: { openSessionId: id, studentId: currentUserId, joinedAt: now },
        update: { status: "joined", joinedAt: now, leftAt: null },
      });
      return {
        openSession,
        student,
        // Quien vuelve el mismo día ya tiene el correo: entrar y salir no debe
        // gastar los envíos diarios.
        notify: !participation || participation.joinedAt <= windowStart,
      };
    });

    if (result.error !== undefined) return { error: result.error };
    joined = result;
  } catch (error) {
    console.error("[open-sessions] No se pudo unir a la tutoría", { openSessionId: id, error });
    return { error: "No pudimos unirte a la tutoría. Inténtalo de nuevo." };
  }

  const { openSession, student, notify } = joined;
  if (notify && student.email) {
    try {
      const mail = await sendOpenSessionJoinedEmail(
        { email: student.email, name: `${student.firstname} ${student.lastname}` },
        {
          id,
          courseName: openSession.course.name,
          tutorName: `${openSession.tutor.firstname} ${openSession.tutor.lastname}`,
          startsAt: openSession.startsAt,
          duration: openSession.duration,
          price: Number(openSession.price),
          topic: openSession.topic,
          online: openSession.online,
          place: openSession.place,
          meetingUrl: openSession.meetingUrl,
        }
      );
      if (!mail.ok) {
        console.error("[open-sessions] No se pudo confirmar la inscripción por correo", {
          openSessionId: id,
          error: mail.error,
        });
      }
    } catch (error) {
      console.error("[open-sessions] Falló el correo de inscripción", { openSessionId: id, error });
    }
  }

  revalidateOpenSessions();
  return { success: "Ya puedes ver el contacto del tutor en tu inicio." };
};

/**
 * Salir, hasta la hora de inicio. Sin candado: solo libera un cupo, y la escritura
 * está condicionada al estado y a la fecha.
 */
export const leaveOpenSession = async (
  openSessionId: number
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = OpenSessionIdSchema.safeParse(openSessionId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }

  try {
    const now = new Date();
    const { count } = await db.openSessionParticipant.updateMany({
      where: {
        openSessionId: parsedId.data,
        studentId: currentUserId,
        status: "joined",
        openSession: { status: "published", startsAt: { gt: now } },
      },
      data: { status: "left", leftAt: now },
    });
    if (count === 0) {
      return { error: "Ya no puedes salir de esta tutoría." };
    }
  } catch (error) {
    console.error("[open-sessions] No se pudo salir de la tutoría", error);
    return { error: "No pudimos sacarte de la tutoría. Inténtalo de nuevo." };
  }

  revalidateOpenSessions();
  return { success: "Tu cupo quedó libre." };
};

/**
 * Cancelar: solo el tutor, antes del inicio, y es final. Con su candado, quien se
 * une a la vez o entra antes y recibe el aviso, o ya la encuentra cancelada.
 */
export const cancelOpenSession = async (
  openSessionId: number,
  reason?: string
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsed = CancelOpenSessionSchema.safeParse({ openSessionId, reason });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? INVALID_SESSION_ERROR };
  }
  const id = parsed.data.openSessionId;
  const cancelReason = parsed.data.reason || null;

  let canceled;
  try {
    canceled = await withTutorScheduleLock(currentUserId, async (tx) => {
      const now = new Date();
      const { count } = await tx.openSession.updateMany({
        where: {
          id,
          tutorId: currentUserId,
          status: "published",
          startsAt: { gt: now },
        },
        data: { status: "canceled", canceledAt: now, cancelReason },
      });
      if (count === 0) return null;

      return tx.openSession.findUniqueOrThrow({
        where: { id },
        select: {
          startsAt: true,
          course: { select: { name: true } },
          tutor: { select: { firstname: true, lastname: true } },
          participants: {
            where: { status: "joined" },
            select: { student: { select: { firstname: true, lastname: true, email: true } } },
          },
        },
      });
    });
  } catch (error) {
    console.error("[open-sessions] No se pudo cancelar", { openSessionId: id, error });
    return { error: "No se pudo cancelar la tutoría. Inténtalo de nuevo." };
  }
  if (!canceled) {
    return { error: "Ya no puedes cancelar esta tutoría." };
  }

  const students = canceled.participants.flatMap(({ student }) =>
    student.email
      ? [{ email: student.email, name: `${student.firstname} ${student.lastname}` }]
      : []
  );
  let notified = true;
  if (students.length > 0) {
    try {
      const mail = await sendOpenSessionCanceledEmails(students, {
        id,
        courseName: canceled.course.name,
        tutorName: `${canceled.tutor.firstname} ${canceled.tutor.lastname}`,
        startsAt: canceled.startsAt,
        reason: cancelReason,
      });
      notified = mail.ok;
      if (!mail.ok) {
        console.error("[open-sessions] No se pudo avisar la cancelación", {
          openSessionId: id,
          recipients: students.length,
          error: mail.error,
        });
      }
    } catch (error) {
      notified = false;
      console.error("[open-sessions] Falló el aviso de cancelación", { openSessionId: id, error });
    }
  }

  revalidateOpenSessions();
  if (students.length === 0) {
    return { success: "No había inscritos." };
  }
  return {
    success: notified
      ? "Avisamos por correo a los inscritos."
      : "Los inscritos la verán cancelada en su inicio, pero no pudimos enviarles el correo.",
  };
};

/** Cierra con ✕ una tarjeta de «Materias que sigues». Solo cambia lo que ve esa persona. */
export const dismissOpenSession = async (
  openSessionId: number
): Promise<OpenSessionActionResult> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: UNAUTHORIZED_ERROR };
  }
  const currentUserId = session.user.id;

  const parsedId = OpenSessionIdSchema.safeParse(openSessionId);
  if (!parsedId.success) {
    return { error: INVALID_SESSION_ERROR };
  }

  try {
    await db.openSessionDismissal.createMany({
      data: [{ userId: currentUserId, openSessionId: parsedId.data }],
      skipDuplicates: true,
    });
  } catch (error) {
    console.error("[open-sessions] No se pudo ocultar la tarjeta", error);
    return { error: "No se pudo ocultar la tutoría. Inténtalo de nuevo." };
  }

  revalidatePath("/home");
  return { success: "No la mostraremos más en tu inicio." };
};
