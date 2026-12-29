import type { Prisma } from "@/generated/prisma/client";
import { sendOpenSessionCanceledEmails } from "@/lib/open-session-mail";
import { withTutorScheduleLock } from "@/lib/tutor-schedule-lock";

/** Resultado para quien canceló: cuántos inscritos había y si se les pudo avisar. */
export type OpenSessionCancellation = { attendeeCount: number; notified: boolean };

/**
 * Cancela una tutoría abierta que no ha empezado y avisa por correo a sus inscritos.
 * No comprueba permisos: eso le toca a la acción que la llama. Con el candado del
 * tutor, quien se une a la vez o entra antes y recibe el aviso, o ya la encuentra
 * cancelada.
 *
 * `null` si no cumple las condiciones: no es de ese tutor, ya empezó, ya se canceló
 * o no cumple `tutor`. Lanza si falla la base; un correo fallido solo se registra.
 */
export const cancelAndNotify = async ({
  id,
  tutorId,
  tutor,
  reason,
  canceledBy,
}: {
  id: number;
  tutorId: string;
  /** Condición extra sobre el tutor, comprobada al escribir. */
  tutor?: (now: Date) => Prisma.UserWhereInput;
  reason: string | null;
  canceledBy: "tutor" | "admin";
}): Promise<OpenSessionCancellation | null> => {
  const canceled = await withTutorScheduleLock(tutorId, async (tx) => {
    const now = new Date();
    const { count } = await tx.openSession.updateMany({
      where: {
        id,
        tutorId,
        status: "published",
        startsAt: { gt: now },
        ...(tutor && { tutor: tutor(now) }),
      },
      data: { status: "canceled", canceledAt: now, cancelReason: reason },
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
  if (!canceled) return null;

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
        reason,
        canceledBy,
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
  return { attendeeCount: students.length, notified };
};

export const describeCancellation = ({ attendeeCount, notified }: OpenSessionCancellation) => {
  if (attendeeCount === 0) return "No había inscritos.";
  return notified
    ? "Avisamos por correo a los inscritos."
    : "Los inscritos la verán cancelada en su inicio, pero no pudimos enviarles el correo.";
};
