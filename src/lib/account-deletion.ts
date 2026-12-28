import { randomUUID } from "node:crypto";
import { del } from "@vercel/blob";
import { db } from "@/lib/db";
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

/** Borra los contactos vencidos. Se llama al leer reportes y al eliminar cuentas; no hay cron. */
export const purgeExpiredContacts = async (now: Date = new Date()) => {
  await db.deletedAccountContact.deleteMany({ where: { expiresAt: { lte: now } } });
};

/**
 * Anonimiza la cuenta, cancela sus tutorías futuras y borra el resto de sus
 * datos, todo o nada. Devuelve null si la cuenta no existe o ya se eliminó.
 */
export const eraseAccount = async (
  userId: string,
  now: Date = new Date()
): Promise<ErasedAccount | null> =>
  db.$transaction(
    async (tx) => {
      // Una solicitud a este tutor comprueba bajo el mismo candado que la cuenta
      // sigue activa: o entra antes y se cancela aquí, o ya no entra.
      await lockTutorSchedule(tx, userId);

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { firstname: true, lastname: true, email: true, image: true },
      });
      if (!user) return null;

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
          role: "USER",
          sessionModality: "BOTH",
        },
      });
      if (count === 0) return null;

      const fullname = `${user.firstname ?? ""} ${user.lastname ?? ""}`.trim();
      const ownSessions = { OR: [{ studentId: userId }, { tutorId: userId }] };

      // Reportes hechos por esta cuenta o sobre ella.
      const recentReport = await tx.sessionReport.findFirst({
        where: {
          createdAt: { gte: new Date(now.getTime() - RETENTION_MS) },
          session: ownSessions,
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

      // Texto libre que podría identificar a la persona. Las sesiones reportadas
      // conservan tema y lugar: son contexto del reporte.
      await tx.individualSession.updateMany({
        where: { studentId: userId },
        data: { studentComment: null },
      });
      await tx.individualSession.updateMany({
        where: { tutorId: userId },
        data: { tutorComment: null },
      });
      await tx.individualSession.updateMany({
        where: { studentId: userId, reports: { none: {} } },
        data: { topic: DELETED_TOPIC },
      });
      await tx.individualSession.updateMany({
        where: { ...ownSessions, reports: { none: {} } },
        data: { place: null, meetingUrl: null },
      });

      await tx.account.deleteMany({ where: { userId } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.userPricingConfiguration.deleteMany({ where: { userId } });
      await tx.tutorCourse.deleteMany({ where: { tutorId: userId } });
      await tx.tutorAvailability.deleteMany({ where: { tutorId: userId } });
      await tx.courseFollow.deleteMany({ where: { userId } });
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
