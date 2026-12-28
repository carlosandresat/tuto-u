"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { sendReportReviewedEmail } from "@/lib/moderation-mail";
import { CloseReportSchema } from "@/schemas/reports";

/** Nota que `reportSession` (src/actions/sessions-data.ts) pone por quien reporta. */
const AUTOMATIC_RATING = { rating: 0, comment: "REPORTED SESSION" };

/**
 * Cierra un reporte abierto como válido (`resolved`) o infundado (`dismissed`).
 * Es definitivo: solo escribe si sigue abierto, así que de dos admins a la vez
 * gana uno.
 *
 * Al declararlo infundado, la tutoría vuelve a los promedios (ver
 * src/lib/report-status.ts); por eso se anula en la misma transacción el 0
 * automático de quien reportó. Una nota que sí puso esa persona se conserva.
 */
export const closeReport = async (
  values: z.infer<typeof CloseReportSchema>
): Promise<{ success: string } | { error: string }> => {
  let adminId: string;
  try {
    adminId = (await requireAdmin()).userId;
  } catch {
    return { error: "Usuario NO AUTORIZADO" };
  }

  const parsed = CloseReportSchema.safeParse(values);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Campos inválidos" };
  }
  const { reportId, status, notes } = parsed.data;

  let reporter: { firstname: string | null; email: string | null; deletedAt: Date | null } | null;
  try {
    reporter = await db.$transaction(async (tx) => {
      const { count } = await tx.sessionReport.updateMany({
        where: { id: reportId, status: "open" },
        data: {
          status,
          resolvedAt: new Date(),
          resolvedById: adminId,
          adminNotes: notes || null,
        },
      });
      if (count === 0) return null;

      const report = await tx.sessionReport.findUniqueOrThrow({
        where: { id: reportId },
        select: {
          sessionId: true,
          reporterId: true,
          reporter: { select: { firstname: true, email: true, deletedAt: true } },
        },
      });

      // Las inscripciones en tutorías abiertas no llevan un 0 automático.
      if (status === "dismissed" && report.sessionId !== null) {
        const { rating, comment } = AUTOMATIC_RATING;
        await tx.individualSession.updateMany({
          where: {
            id: report.sessionId,
            studentId: report.reporterId,
            studentRating: rating,
            studentComment: comment,
          },
          data: { studentRating: null, studentComment: null },
        });
        await tx.individualSession.updateMany({
          where: {
            id: report.sessionId,
            tutorId: report.reporterId,
            tutorRating: rating,
            tutorComment: comment,
          },
          data: { tutorRating: null, tutorComment: null },
        });
      }
      return report.reporter;
    });
  } catch (error) {
    console.error("Failed to close the report:", error);
    return { error: "No se pudo cerrar el reporte. Inténtalo de nuevo." };
  }

  // También si ya estaba cerrado: así la página muestra lo que decidió el otro admin.
  revalidatePath("/admin/reports");
  if (!reporter) {
    return { error: "Este reporte ya no está abierto. Es posible que otro admin lo haya cerrado." };
  }

  if (reporter.email && !reporter.deletedAt) {
    const mail = await sendReportReviewedEmail(reporter.email, reporter.firstname || "Estudiante");
    if (!mail.ok) {
      console.error("[reports] No se pudo avisar a quien reportó", { reportId, error: mail.error });
    }
  }
  return { success: "Reporte cerrado." };
};
