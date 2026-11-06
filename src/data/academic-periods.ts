import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import {
  getPeriodStatus,
  isRegularTerm,
  periodLabel,
  periodLastDay,
  utcToEcuadorDay,
  type PeriodStatus,
} from "@/lib/academic-period";

export type AcademicPeriodRow = {
  id: number;
  label: string;
  isRegular: boolean;
  // Días de calendario "YYYY-MM-DD" (ambos inclusivos).
  startsOn: string;
  endsOn: string;
  status: PeriodStatus;
  mentorCount: number;
};

type PeriodWithCount = {
  id: number;
  year: number;
  term: number;
  startsAt: Date;
  endsAt: Date;
  _count: { mentors: number };
};

export function toPeriodRow(period: PeriodWithCount, now: Date): AcademicPeriodRow {
  return {
    id: period.id,
    label: periodLabel(period),
    isRegular: isRegularTerm(period.term),
    startsOn: utcToEcuadorDay(period.startsAt),
    endsOn: periodLastDay(period.endsAt),
    status: getPeriodStatus(period, now),
    mentorCount: period._count.mentors,
  };
}

/** Todos los periodos (semestres e intensivos), del más reciente al más antiguo. */
export async function getAllAcademicPeriods(): Promise<AcademicPeriodRow[]> {
  await requireAdmin();

  try {
    const periods = await db.academicPeriod.findMany({
      orderBy: { startsAt: "desc" },
      include: { _count: { select: { mentors: true } } },
    });
    const now = new Date();
    return periods.map((period) => toPeriodRow(period, now));
  } catch (error) {
    console.error("Failed to fetch academic periods:", error);
    throw new Error("Unable to fetch academic periods.");
  }
}
