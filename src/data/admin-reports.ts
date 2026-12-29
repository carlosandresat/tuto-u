import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { purgeExpiredContacts } from "@/lib/account-deletion";
import { moderatedAccountSelect, toModeratedAccount } from "@/lib/moderated-account";

// DELIBERATE PII EXCEPTION: everywhere else in this codebase (see src/data/sessions.ts)
// tutor/student email and whatsapp are only returned once a session's status is
// "accepted". This view is exempt from that gate on purpose — admin moderation of a
// filed report needs to contact both parties regardless of the underlying session's
// status. Do not "fix" this back to a status check.

const RETAINED_CONTACT_SELECT = { select: { fullname: true, email: true } } as const;

type ReportParty = {
  firstname: string | null;
  lastname: string | null;
  email: string | null;
  retainedContact?: { fullname: string; email: string } | null;
};

const partySelect = () => ({
  select: {
    ...moderatedAccountSelect(),
    whatsapp: true,
    retainedContact: RETAINED_CONTACT_SELECT,
  } as const,
});

/** Una cuenta eliminada con un reporte reciente conserva un tiempo su contacto. */
const partyIdentity = (party: ReportParty) =>
  party.retainedContact
    ? {
        fullname: `${party.retainedContact.fullname} (cuenta eliminada)`,
        email: party.retainedContact.email,
      }
    : { fullname: `${party.firstname} ${party.lastname}`, email: party.email || "" };

type ReportedSession<Party> = {
  id: number;
  sessionDateTime: Date;
  topic: string;
  status: string;
  course: { name: string };
  student: Party;
  tutor: Party;
};

/** La tutoría reportada, venga de una individual o de una inscripción en una abierta. */
const reportedSession = <Party>(report: {
  session: ReportedSession<Party> | null;
  openParticipant: {
    student: Party;
    openSession: Omit<ReportedSession<Party>, "sessionDateTime" | "student"> & { startsAt: Date };
  } | null;
}): ReportedSession<Party> => {
  if (report.session) return report.session;
  if (report.openParticipant) {
    const { student, openSession } = report.openParticipant;
    return { ...openSession, sessionDateTime: openSession.startsAt, student };
  }
  // Un CHECK de la base lo impide.
  throw new Error("Report without a session.");
};

/** Los abiertos primero, del más nuevo al más antiguo; después los cerrados, por fecha de cierre. */
export const getReports = async () => {
  const { userId: adminId } = await requireAdmin();

  try {
    await purgeExpiredContacts();
    const party = partySelect();
    const reports = await db.sessionReport.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        reporter: party,
        resolvedBy: { select: { firstname: true, lastname: true } },
        session: {
          select: {
            id: true,
            sessionDateTime: true,
            topic: true,
            status: true,
            course: {
              select: {
                name: true,
              },
            },
            student: party,
            tutor: party,
          },
        },
        openParticipant: {
          select: {
            student: party,
            openSession: {
              select: {
                id: true,
                startsAt: true,
                topic: true,
                status: true,
                course: { select: { name: true } },
                tutor: party,
              },
            },
          },
        },
      },
    });

    const rows = reports.map((report) => {
      const session = reportedSession(report);
      const counterpart =
        session.student.id === report.reporterId ? session.tutor : session.student;

      const reporter = partyIdentity(report.reporter);
      const other = partyIdentity(counterpart);

      return {
        reportId: report.id,
        description: report.description,
        createdAt: report.createdAt,
        reporterFullname: reporter.fullname,
        reporterEmail: reporter.email,
        reporterWhatsapp: report.reporter.whatsapp,
        counterpartFullname: other.fullname,
        counterpartEmail: other.email,
        counterpartWhatsapp: counterpart.whatsapp,
        isOpenSession: report.session === null,
        sessionId: session.id,
        sessionDateTime: session.sessionDateTime,
        sessionTopic: session.topic,
        sessionCourse: session.course.name,
        sessionStatus: session.status,
        reporterAccount: toModeratedAccount(report.reporter, adminId),
        counterpartAccount: toModeratedAccount(counterpart, adminId),
        status: report.status,
        resolvedAt: report.resolvedAt,
        resolvedByFullname: report.resolvedBy
          ? `${report.resolvedBy.firstname} ${report.resolvedBy.lastname}`
          : null,
        adminNotes: report.adminNotes,
      };
    });

    const closedAt = (row: (typeof rows)[number]) =>
      row.status === "open" ? Infinity : (row.resolvedAt?.getTime() ?? 0);
    // `sort` es estable: los abiertos conservan el orden de la consulta.
    return rows.sort((a, b) => (closedAt(a) === closedAt(b) ? 0 : closedAt(b) - closedAt(a)));
  } catch (error) {
    console.error("Failed to fetch session reports:", error);
    throw new Error("Unable to fetch session reports.");
  }
};

export const getReportCount = async () => {
  await requireAdmin();

  try {
    return await db.sessionReport.count();
  } catch (error) {
    console.error("Failed to count session reports:", error);
    throw new Error("Unable to count session reports.");
  }
};
