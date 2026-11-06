"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMentorAdmin } from "@/lib/admin";
import { getPeriodStatus, isPeriodClosed, isRegularTerm } from "@/lib/academic-period";
import { parseMentorEmails, syncMentorAchievementsForEmails } from "@/lib/mentors";
import { MentorEmailsSchema } from "@/schemas";

// La identidad y el permiso salen SIEMPRE de requireMentorAdmin() (auth() + rol
// leído de la BD); ninguna acción acepta un userId del cliente. Los periodos
// los crea el admin general (actions/academic-periods.ts); aquí solo se
// gestionan las listas de mentores, y solo en semestres normales.
async function authorize(): Promise<{ userId: string } | null> {
  try {
    return await requireMentorAdmin();
  } catch {
    return null;
  }
}

export const addMentors = async (data: z.infer<typeof MentorEmailsSchema>) => {
  const admin = await authorize();
  if (!admin) {
    return { error: "Usuario NO AUTORIZADO" };
  }

  const validatedFields = MentorEmailsSchema.safeParse(data);
  if (!validatedFields.success) {
    return { error: "Campos inválidos" };
  }

  const { periodId } = validatedFields.data;
  const { emails, invalid } = parseMentorEmails(validatedFields.data.emails);

  if (invalid.length > 0) {
    return {
      error: `Estos correos no son institucionales (@yachaytech.edu.ec): ${invalid.join(", ")}`,
    };
  }
  if (emails.length === 0) {
    return { error: "Ingresa al menos un correo" };
  }

  let added = 0;
  try {
    const period = await db.academicPeriod.findUnique({ where: { id: periodId } });
    if (!period) {
      return { error: "El periodo no existe" };
    }
    if (!isRegularTerm(period.term)) {
      return { error: "Los mentores solo se designan en semestres normales, no en intensivos" };
    }
    const now = new Date();
    if (isPeriodClosed(period, now)) {
      return { error: "No se pueden agregar mentores a periodos anteriores" };
    }

    const result = await db.mentorAssignment.createMany({
      data: emails.map((email) => ({ email, periodId, addedById: admin.userId })),
      skipDuplicates: true,
    });
    added = result.count;

    // Periodo vigente: el logro se otorga ya a quienes tienen cuenta. Para un
    // periodo futuro se otorga al iniciar (ver syncMentorAchievements).
    if (getPeriodStatus(period, now) === "current") {
      await syncMentorAchievementsForEmails(emails, now);
    }
  } catch (error) {
    console.error("Failed to add mentors:", error);
    return { error: "Hubo un error en el sistema. Contacta con los administradores por favor" };
  }

  revalidatePath("/mentors");
  const skipped = emails.length - added;
  return {
    success:
      skipped > 0
        ? `${added} mentor(es) agregado(s); ${skipped} ya estaba(n) en la lista`
        : `${added} mentor(es) agregado(s)`,
  };
};

export const removeMentor = async (assignmentId: number) => {
  const admin = await authorize();
  if (!admin) {
    return { error: "Usuario NO AUTORIZADO" };
  }

  try {
    const assignment = await db.mentorAssignment.findUnique({
      where: { id: assignmentId },
      include: { period: true },
    });
    if (!assignment) {
      return { error: "La designación no existe" };
    }
    const now = new Date();
    if (isPeriodClosed(assignment.period, now)) {
      return { error: "No se pueden modificar mentores de periodos anteriores" };
    }

    // Si el periodo ya empezó, el logro se ganó aunque la persona aún no haya
    // abierto sus logros (la sincronización es perezosa): se otorga antes de
    // quitarla, y se conserva.
    if (getPeriodStatus(assignment.period, now) === "current") {
      await syncMentorAchievementsForEmails([assignment.email], now);
    }

    await db.mentorAssignment.delete({ where: { id: assignmentId } });
  } catch (error) {
    console.error("Failed to remove mentor:", error);
    return { error: "Hubo un error en el sistema. Contacta con los administradores por favor" };
  }

  revalidatePath("/mentors");
  return { success: "Mentor retirado del periodo" };
};
