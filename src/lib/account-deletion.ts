import { randomUUID } from "node:crypto";
import { del } from "@vercel/blob";
import type { Prisma } from "@/generated/prisma/client";
import { isSuspended } from "@/lib/account-status";
import { db } from "@/lib/db";
import { lockOpenSessionJoins } from "@/lib/open-session-agenda";
import { sendOpenSessionCanceledEmails } from "@/lib/open-session-mail";
import { lockTutorSchedule } from "@/lib/tutor-schedule-lock";

/**
 * Eliminación de una cuenta. No "use server" aquí: `eraseAccount` recibe un
 * userId, así que solo la puede llamar una acción que ya comprobó la sesión.
 *
 * La fila de `User` no se borra: se vacía. Sus tutorías son también historial de
 * la otra persona (y cuentan en sus promedios), y las claves foráneas lo impiden.
 * Si agregas un dato personal al esquema, bórralo aquí e inclúyelo en
 * src/data/account-export.ts.
 */

export const DELETED_FIRSTNAME = "Cuenta";
export const DELETED_LASTNAME = "eliminada";
export const DELETED_TOPIC = "Tema eliminado";

/**
 * Si hubo un reporte en este plazo, se conservan nombre y correo por otro tanto:
 * eliminar la cuenta no debe servir para esquivar una denuncia. Si cambias el
 * plazo, cambia también la Política de Privacidad.
 */
export const REPORT_CONTACT_RETENTION_DAYS = 90;
const RETENTION_MS = REPORT_CONTACT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/**
 * El 0 que `reportSession` (src/actions/sessions-data.ts) pone por quien reporta sin
 * haber calificado. No lo escribió nadie, así que se conserva: `closeReport`
 * (src/actions/reports.ts) lo busca tal cual para anularlo si el reporte es infundado.
 */
const AUTOMATIC_RATING = { rating: 0, comment: "REPORTED SESSION" };

export type CanceledSession = {
  courseName: string;
  sessionDateTime: Date;
  recipientEmail: string | null;
  recipientName: string;
};

export type ErasedAccount = {
  fullname: string;
  image: string | null;
  canceledSessions: CanceledSession[];
};

type CanceledOpenSession = {
  id: number;
  courseName: string;
  startsAt: Date;
  students: { email: string; name: string }[];
};

/** Borra los contactos vencidos. Se llama al leer reportes y al eliminar cuentas; no hay cron. */
export const purgeExpiredContacts = async (now: Date = new Date()) => {
  await db.deletedAccountContact.deleteMany({ where: { expiresAt: { lte: now } } });
};

/**
 * Cancela las tutorías abiertas que esta cuenta publicó y no han empezado, y saca a
 * la persona de aquellas a las que se unió. Devuelve las canceladas, con sus
 * inscritos por avisar.
 */
const leaveOpenSessions = async (
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date
): Promise<CanceledOpenSession[]> => {
  const upcoming = { status: "published", startsAt: { gt: now } };
  const taught = await tx.openSession.findMany({
    where: { tutorId: userId, ...upcoming },
    orderBy: { startsAt: "asc" },
    select: {
      id: true,
      startsAt: true,
      course: { select: { name: true } },
      participants: {
        where: { status: "joined" },
        select: { student: { select: { firstname: true, lastname: true, email: true } } },
      },
    },
  });
  await tx.openSession.updateMany({
    where: { tutorId: userId, ...upcoming },
    data: { status: "canceled", canceledAt: now },
  });
  await tx.openSessionParticipant.updateMany({
    where: { studentId: userId, status: "joined", openSession: upcoming },
    data: { status: "left", leftAt: now },
  });

  return taught.map(({ id, startsAt, course, participants }) => ({
    id,
    startsAt,
    courseName: course.name,
    students: participants.flatMap(({ student }) =>
      student.email
        ? [{ email: student.email, name: `${student.firstname} ${student.lastname}` }]
        : []
    ),
  }));
};

/** Lo mismo que se borra de las individuales, en las abiertas de esta cuenta. */
const eraseOpenSessionTexts = async (tx: Prisma.TransactionClient, userId: string) => {
  await tx.openSessionParticipant.updateMany({
    where: { studentId: userId },
    data: { studentComment: null },
  });
  await tx.openSessionParticipant.updateMany({
    where: { openSession: { tutorId: userId } },
    data: { tutorComment: null },
  });
  await tx.openSession.updateMany({
    where: { tutorId: userId },
    data: { cancelReason: null },
  });
  // Basta un inscrito con un reporte para conservar el contexto de la sesión.
  await tx.openSession.updateMany({
    where: { tutorId: userId, participants: { none: { reports: { some: {} } } } },
    data: { topic: DELETED_TOPIC, place: null, meetingUrl: null },
  });
};

/** Avisa a los inscritos. Nunca lanza: la cuenta ya se eliminó. */
const notifyCanceledOpenSessions = async (tutorName: string, sessions: CanceledOpenSession[]) => {
  // Una por una: Resend limita los envíos por segundo.
  for (const { id, courseName, startsAt, students } of sessions) {
    if (students.length === 0) continue;
    try {
      const mail = await sendOpenSessionCanceledEmails(students, {
        id,
        courseName,
        tutorName,
        startsAt,
        reason: null,
        canceledBy: "tutor",
      });
      if (!mail.ok) {
        console.error("[account] No se pudo avisar la cancelación de una tutoría abierta", {
          openSessionId: id,
          recipients: students.length,
          error: mail.error,
        });
      }
    } catch (error) {
      console.error("[account] Falló el aviso de una tutoría abierta", { openSessionId: id, error });
    }
  }
};

/**
 * Anonimiza la cuenta, cancela sus tutorías futuras y borra el resto de sus
 * datos, todo o nada. Al confirmarse, avisa a los inscritos en sus tutorías
 * abiertas; de las individuales avisa quien llama. Devuelve null si la cuenta no
 * existe o ya se eliminó.
 *
 * Lanza si la cuenta está suspendida: eliminarla borraría el motivo y dejaría
 * registrarse otra vez con el mismo correo. Quien está suspendido no puede entrar,
 * así que solo pasa si la suspenden mientras se elimina.
 */
export const eraseAccount = async (
  userId: string,
  now: Date = new Date()
): Promise<ErasedAccount | null> => {
  const erased = await db.$transaction(
    async (tx) => {
      // Una solicitud a este tutor, una inscripción en su tutoría abierta y una
      // publicación suya comprueban bajo los mismos candados que la cuenta sigue
      // activa: o entran antes y se cancelan aquí, o ya no entran. Con el primero
      // pasa igual cuando esta persona se une. Siempre en este orden (ver
      // src/lib/open-session-agenda.ts).
      await lockOpenSessionJoins(tx, userId);
      await lockTutorSchedule(tx, userId);

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          firstname: true,
          lastname: true,
          email: true,
          image: true,
          suspendedAt: true,
          suspendedUntil: true,
        },
      });
      if (!user) return null;
      if (isSuspended(user, now)) {
        throw new Error("A suspended account cannot be deleted.");
      }

      // Va primero y condicionado a `deletedAt`: un doble envío no pasa de aquí.
      const { count } = await tx.user.updateMany({
        where: { id: userId, deletedAt: null },
        data: {
          deletedAt: now,
          firstname: DELETED_FIRSTNAME,
          lastname: DELETED_LASTNAME,
          username: `eliminada-${randomUUID()}`,
          email: null,
          emailVerified: null,
          password: null,
          passwordChangedAt: null,
          image: null,
          description: null,
          whatsapp: null,
          termsAcceptedAt: null,
          termsVersion: null,
          suspendedAt: null,
          suspendedUntil: null,
          suspensionReason: null,
          role: "USER",
          sessionModality: "BOTH",
        },
      });
      if (count === 0) return null;

      const fullname = `${user.firstname ?? ""} ${user.lastname ?? ""}`.trim();
      const ownSessions = { OR: [{ studentId: userId }, { tutorId: userId }] };

      // Reportes hechos por esta cuenta o sobre ella, también los ya revisados.
      const recentReport = await tx.sessionReport.findFirst({
        where: {
          createdAt: { gte: new Date(now.getTime() - RETENTION_MS) },
          OR: [
            { session: ownSessions },
            {
              openParticipant: {
                OR: [{ studentId: userId }, { openSession: { tutorId: userId } }],
              },
            },
          ],
        },
        select: { id: true },
      });
      if (recentReport && user.email) {
        await tx.deletedAccountContact.create({
          data: {
            userId,
            fullname,
            email: user.email,
            expiresAt: new Date(now.getTime() + RETENTION_MS),
          },
        });
      }

      const upcomingWhere = {
        ...ownSessions,
        status: { in: ["requested", "accepted"] },
        sessionDateTime: { gt: now },
      };
      const person = { select: { firstname: true, lastname: true, email: true } };
      const upcoming = await tx.individualSession.findMany({
        where: upcomingWhere,
        select: {
          studentId: true,
          sessionDateTime: true,
          course: { select: { name: true } },
          student: person,
          tutor: person,
        },
      });
      await tx.individualSession.updateMany({
        where: upcomingWhere,
        data: { status: "canceled" },
      });
      const canceledOpenSessions = await leaveOpenSessions(tx, userId, now);

      // Texto libre que podría identificar a la persona. Las sesiones reportadas
      // conservan tema y lugar: son contexto del reporte.
      const { rating, comment } = AUTOMATIC_RATING;
      await tx.individualSession.updateMany({
        where: { studentId: userId, NOT: { studentRating: rating, studentComment: comment } },
        data: { studentComment: null },
      });
      await tx.individualSession.updateMany({
        where: { tutorId: userId, NOT: { tutorRating: rating, tutorComment: comment } },
        data: { tutorComment: null },
      });
      // No se guarda quién canceló: el motivo pudo escribirlo cualquiera de los dos.
      await tx.individualSession.updateMany({
        where: ownSessions,
        data: { cancelReason: null },
      });
      await tx.individualSession.updateMany({
        where: { studentId: userId, reports: { none: {} } },
        data: { topic: DELETED_TOPIC },
      });
      await tx.individualSession.updateMany({
        where: { ...ownSessions, reports: { none: {} } },
        data: { place: null, meetingUrl: null },
      });
      await eraseOpenSessionTexts(tx, userId);

      await tx.account.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.userPricingConfiguration.deleteMany({ where: { userId } });
      await tx.tutorCourse.deleteMany({ where: { tutorId: userId } });
      await tx.tutorAvailability.deleteMany({ where: { tutorId: userId } });
      await tx.courseFollow.deleteMany({ where: { userId } });
      await tx.openSessionDismissal.deleteMany({ where: { userId } });
      await tx.userAchievement.deleteMany({ where: { userId } });
      if (user.email) {
        // Tablas que identifican por correo, sin clave foránea.
        await tx.mentorAssignment.deleteMany({ where: { email: user.email } });
        await tx.emailVerificationCode.deleteMany({ where: { email: user.email } });
        await tx.passwordResetToken.deleteMany({ where: { email: user.email } });
        await tx.verificationToken.deleteMany({ where: { identifier: user.email } });
      }

      return {
        fullname,
        image: user.image,
        canceledOpenSessions,
        canceledSessions: upcoming.map((row) => {
          const other = row.studentId === userId ? row.tutor : row.student;
          return {
            courseName: row.course.name,
            sessionDateTime: row.sessionDateTime,
            recipientEmail: other.email,
            recipientName: `${other.firstname} ${other.lastname}`,
          };
        }),
      };
    },
    // Son muchas consultas seguidas: el límite por defecto (5 s) queda justo.
    { timeout: 20_000 }
  );
  if (!erased) return null;

  const { canceledOpenSessions, ...account } = erased;
  await notifyCanceledOpenSessions(account.fullname, canceledOpenSessions);
  return account;
};

/**
 * Borra la foto de Vercel Blob. Solo en producción: la base de desarrollo es una
 * copia y sus fotos pueden ser las reales. Nunca lanza.
 */
export const deleteProfilePicture = async (image: string | null) => {
  if (!image) return;
  if (process.env.VERCEL_ENV !== "production") {
    console.log("[account] Fuera de producción no se borra la foto de perfil");
    return;
  }
  try {
    await del(`${process.env.NEXT_PUBLIC_BLOB_STORAGE_URL}/profile-pictures/${image}`);
  } catch (error) {
    // La ruta queda en el registro para poder borrarla a mano.
    console.error("[account] No se pudo borrar la foto de perfil", { image, error });
  }
};
