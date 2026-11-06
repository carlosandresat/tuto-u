"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import {
  getPeriodStatus,
  isPeriodClosed,
  isRegularTerm,
  periodLabel,
  periodRangeFromDays,
  rangesOverlap,
} from "@/lib/academic-period";
import { AcademicPeriodSchema } from "@/schemas";

// Los periodos los crea el admin general (ADMIN_EMAILS); el admin de mentores
// solo gestiona las listas de mentores de cada semestre (actions/mentors.ts).
async function authorize(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

function revalidatePeriodPages() {
  revalidatePath("/admin/periods");
  revalidatePath("/mentors");
}

export const createAcademicPeriod = async (data: z.infer<typeof AcademicPeriodSchema>) => {
  if (!(await authorize())) {
    return { error: "Usuario NO AUTORIZADO" };
  }

  const validatedFields = AcademicPeriodSchema.safeParse(data);
  if (!validatedFields.success) {
    return { error: "Campos inválidos" };
  }

  const { year, startsOn, endsOn } = validatedFields.data;
  const term = Number(validatedFields.data.term);
  const range = periodRangeFromDays(startsOn, endsOn);
  const now = new Date();
  const label = periodLabel({ year, term });

  if (year < now.getUTCFullYear() - 1) {
    return { error: "No se pueden crear periodos de años anteriores" };
  }
  if (isPeriodClosed(range, now)) {
    return { error: "No se pueden crear periodos que ya terminaron" };
  }

  try {
    const existing = await db.academicPeriod.findMany({
      select: { year: true, term: true, startsAt: true, endsAt: true },
    });
    if (existing.some((p) => p.year === year && p.term === term)) {
      return { error: `El periodo ${label} ya existe` };
    }
    const overlapping = existing.find((p) => rangesOverlap(p, range));
    if (overlapping) {
      return { error: `Las fechas se solapan con el periodo ${periodLabel(overlapping)}` };
    }

    if (isRegularTerm(term)) {
      // Semestre y logro nacen juntos: un semestre sin logro no podría otorgarlo.
      await db.$transaction(async (tx) => {
        const achievement = await tx.achievement.create({
          data: {
            name: `Mentor ${label}`,
            description: `Fuiste designado Mentor Yachay Tech en el periodo ${label}.`,
            // Tiers en minúsculas, como los lee achievement-card.tsx.
            tier: "unique",
            // Ícono monocromo (negro sobre transparente) como el resto de
            // public/achievements; `true` = negro en modo claro, blanco en oscuro.
            imageUrl: "mentor.png",
            isInverted: true,
          },
        });
        await tx.academicPeriod.create({
          data: { year, term, ...range, achievementId: achievement.id },
        });
      });
    } else {
      // El intensivo no tiene mentores propios ni logro.
      await db.academicPeriod.create({ data: { year, term, ...range } });
    }
  } catch (error) {
    console.error("Failed to create academic period:", error);
    return { error: "Hubo un error en el sistema. Contacta con los administradores por favor" };
  }

  revalidatePeriodPages();
  return { success: `Periodo ${label} creado` };
};

export const deleteAcademicPeriod = async (periodId: number) => {
  if (!(await authorize())) {
    return { error: "Usuario NO AUTORIZADO" };
  }

  try {
    const period = await db.academicPeriod.findUnique({
      where: { id: periodId },
      include: { _count: { select: { mentors: true } } },
    });
    if (!period) {
      return { error: "El periodo no existe" };
    }
    // Un periodo iniciado ya pudo otorgar su logro o tener sesiones: borrarlo
    // reescribiría historia.
    if (getPeriodStatus(period) !== "future") {
      return { error: "Solo se pueden eliminar periodos que aún no empiezan" };
    }
    if (period._count.mentors > 0) {
      return { error: "El admin de mentores debe quitar primero a los mentores de este periodo" };
    }

    await db.$transaction([
      db.academicPeriod.delete({ where: { id: periodId } }),
      ...(period.achievementId === null
        ? []
        : [db.achievement.delete({ where: { id: period.achievementId } })]),
    ]);
  } catch (error) {
    console.error("Failed to delete academic period:", error);
    return { error: "Hubo un error en el sistema. Contacta con los administradores por favor" };
  }

  revalidatePeriodPages();
  return { success: "Periodo eliminado" };
};
