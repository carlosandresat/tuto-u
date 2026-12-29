import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getFeedback, type AttendeeFeedback } from "@/lib/feedback-rules";
import { getRatingWindowStart } from "@/lib/session-status";

type PendingOpenSession = { courseName: string; startsAt: Date };

/** Una tutoría abierta en la que el usuario todavía no califica al tutor. */
export type PendingTutorRating = PendingOpenSession & { participantId: number; tutorName: string };

/** Una tutoría que publicó, con todos sus inscritos: alguno sigue sin calificar. */
export type PendingAttendeeRatings = PendingOpenSession & {
  openSessionId: number;
  attendees: AttendeeFeedback[];
};

const fullName = (person: { firstname: string | null; lastname: string | null }) =>
  `${person.firstname} ${person.lastname}`;

/**
 * Tutorías abiertas terminadas por calificar, dentro del plazo y de la más reciente a
 * la más antigua. Las que publicó van una por sesión, sin las que cerró con ✕.
 */
export const getPendingOpenRatings = async (): Promise<{
  asStudent: PendingTutorRating[];
  asTutor: PendingAttendeeRatings[];
}> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;
  const now = new Date();
  const inWindow = {
    status: "published",
    startsAt: { lt: now, gte: getRatingWindowStart(now) },
  };

  const [joined, taught] = await Promise.all([
    db.openSessionParticipant.findMany({
      where: {
        studentId: currentUserId,
        status: "joined",
        studentRating: null,
        reports: { none: { reporterId: currentUserId } },
        openSession: inWindow,
      },
      orderBy: { openSession: { startsAt: "desc" } },
      select: {
        id: true,
        openSession: {
          select: {
            startsAt: true,
            duration: true,
            course: { select: { name: true } },
            tutor: { select: { firstname: true, lastname: true } },
          },
        },
      },
    }),
    db.openSession.findMany({
      where: {
        ...inWindow,
        tutorId: currentUserId,
        dismissals: { none: { userId: currentUserId } },
      },
      orderBy: { startsAt: "desc" },
      select: {
        id: true,
        startsAt: true,
        duration: true,
        course: { select: { name: true } },
        participants: {
          where: { status: "joined" },
          orderBy: { joinedAt: "asc" },
          select: {
            id: true,
            tutorRating: true,
            student: { select: { firstname: true, lastname: true } },
            reports: { where: { reporterId: currentUserId }, select: { id: true }, take: 1 },
          },
        },
      },
    }),
  ]);

  return {
    asStudent: joined
      .filter(
        ({ openSession: { startsAt, duration } }) =>
          getFeedback({ startsAt, duration, ownRating: null, reported: false }, now).canRate
      )
      .map(({ id, openSession }) => ({
        participantId: id,
        courseName: openSession.course.name,
        tutorName: fullName(openSession.tutor),
        startsAt: openSession.startsAt,
      })),
    asTutor: taught
      .map(({ id, startsAt, duration, course, participants }) => ({
        openSessionId: id,
        courseName: course.name,
        startsAt,
        attendees: participants.map((participant) => ({
          participantId: participant.id,
          name: fullName(participant.student),
          ...getFeedback(
            {
              startsAt,
              duration,
              ownRating: participant.tutorRating === null ? null : Number(participant.tutorRating),
              reported: participant.reports.length > 0,
            },
            now
          ),
        })),
      }))
      .filter(({ attendees }) => attendees.some(({ canRate }) => canRate)),
  };
};
