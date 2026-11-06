import { db } from "@/lib/db";
import { requireMentorAdmin } from "@/lib/admin";
import { REGULAR_TERMS } from "@/lib/academic-period";
import { toPeriodRow, type AcademicPeriodRow } from "@/data/academic-periods";

export type { AcademicPeriodRow };

export type MentorAssignmentRow = {
  id: number;
  email: string;
  // null = el correo todavía no tiene cuenta en Tuto-U.
  name: string | null;
  username: string | null;
};

/** Semestres en los que se gestionan mentores; los intensivos no se muestran. */
export async function getMentorPeriods(): Promise<AcademicPeriodRow[]> {
  await requireMentorAdmin();

  try {
    const periods = await db.academicPeriod.findMany({
      where: { term: { in: REGULAR_TERMS } },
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

export async function getMentorAssignments(periodId: number): Promise<MentorAssignmentRow[]> {
  await requireMentorAdmin();

  try {
    const assignments = await db.mentorAssignment.findMany({
      where: { periodId },
      orderBy: { email: "asc" },
      select: { id: true, email: true },
    });
    if (assignments.length === 0) return [];

    const users = await db.user.findMany({
      where: {
        OR: assignments.map((a) => ({ email: { equals: a.email, mode: "insensitive" as const } })),
      },
      select: { email: true, firstname: true, lastname: true, username: true },
    });
    const usersByEmail = new Map(
      users.flatMap((u) => (u.email ? [[u.email.toLowerCase(), u] as const] : []))
    );

    return assignments.map((assignment) => {
      const user = usersByEmail.get(assignment.email);
      return {
        id: assignment.id,
        email: assignment.email,
        name: user ? `${user.firstname ?? ""} ${user.lastname ?? ""}`.trim() : null,
        username: user?.username ?? null,
      };
    });
  } catch (error) {
    console.error("Failed to fetch mentor assignments:", error);
    throw new Error("Unable to fetch mentor assignments.");
  }
}
