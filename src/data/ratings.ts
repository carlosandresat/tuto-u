import { db } from "@/lib/db";
import { auth } from "@/auth";
import { activeAccountWhere } from "@/lib/account-status";
import { getActiveMentorIds } from "@/lib/mentors";
import { WITHOUT_VALID_REPORT } from "@/lib/report-status";
import type { Prisma } from "@/generated/prisma/client";

const filterDate = new Date("2024-08-15");

/**
 * Sesiones que cuentan para el promedio público: aceptadas, que ya
 * ocurrieron y sin ningún reporte (D1), salvo los que un admin declaró
 * infundados. Una nota en una sesión cancelada o
 * futura no es real, y un reporte deja la nota del reportante en 0, así que
 * ninguna de las dos debe mover el promedio.
 */
const countedSessionWhere = (
  ratingField: "studentRating" | "tutorRating"
): Prisma.IndividualSessionWhereInput => ({
  ...(ratingField === "studentRating"
    ? { studentRating: { not: null } }
    : { tutorRating: { not: null } }),
  status: "accepted",
  sessionDateTime: { gte: filterDate, lt: new Date() },
  reports: WITHOUT_VALID_REPORT,
});

export const getRatedTutors = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("You must be signed in to perform this action");
  }
  try {
    const ratedTutors = await db.user.findMany({
      where: {
        ...activeAccountWhere(),
        tutorSessions: {
          // Assuming `tutorSessions` is the relation name in the User model for sessions where the user is a tutor
          some: countedSessionWhere("studentRating"),
        },
      },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        image: true, // Assuming this is the field for the tutor's picture URL
        tutorSessions: {
          where: countedSessionWhere("studentRating"),
          select: {
            studentRating: true,
          },
        },
      },
    });

    const mentorIds = await getActiveMentorIds(ratedTutors.map((tutor) => tutor.id));

    // Map through the tutors to calculate the average rating and count reviews
    const tutorsWithRatings = ratedTutors
      .map((tutor) => ({
        id: tutor.id,
        tutor: `${tutor.firstname} ${tutor.lastname}`,
        isMentor: mentorIds.has(tutor.id),
        pic_url: tutor.image,
        rating: calculateAverage(
          tutor.tutorSessions.map((session) => Number(session.studentRating))
        ),
        nreviews: tutor.tutorSessions.length,
      }))
      .sort((a, b) => b.rating - a.rating || b.nreviews - a.nreviews); // Sort by rating in descending order

    return tutorsWithRatings;
  } catch (error) {
    console.error("Failed to fetch rated tutors:", error);
    throw new Error("Unable to fetch rated tutors.");
  }
};

export const getRatedStudents = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("You must be signed in to perform this action");
  }
  try {
    const ratedStudents = await db.user.findMany({
      where: {
        ...activeAccountWhere(),
        studentSessions: {
          // Assuming `tutorSessions` is the relation name in the User model for sessions where the user is a tutor
          some: countedSessionWhere("tutorRating"),
        },
      },
      select: {
        id: true,
        firstname: true,
        lastname: true,
        image: true, // Assuming this is the field for the tutor's picture URL
        studentSessions: {
          where: countedSessionWhere("tutorRating"),
          select: {
            tutorRating: true,
          },
        },
      },
    });

    // Map through the tutors to calculate the average rating and count reviews
    const studentsWithRatings = ratedStudents
      .map((student) => ({
        id: student.id,
        student: `${student.firstname} ${student.lastname}`,
        pic_url: student.image,
        rating: calculateAverage(
          student.studentSessions.map((session) => Number(session.tutorRating))
        ),
        nreviews: student.studentSessions.length,
      }))
      .sort((a, b) => b.rating - a.rating || b.nreviews - a.nreviews); // Sort by rating in descending order

    return studentsWithRatings;
  } catch (error) {
    console.error("Failed to fetch rated tutors:", error);
    throw new Error("Unable to fetch rated tutors.");
  }
};

/** Promedio y conteo por tutor, con la misma regla que `getRatedTutors`. */
const summarizeTutorRatings = async (
  tutorIds: string[]
): Promise<Map<string, { rating: number; reviews: number }>> => {
  if (tutorIds.length === 0) return new Map();

  const rows = await db.individualSession.groupBy({
    by: ["tutorId"],
    where: { tutorId: { in: tutorIds }, ...countedSessionWhere("studentRating") },
    _avg: { studentRating: true },
    _count: { studentRating: true },
  });

  return new Map(
    rows.map((row) => [
      row.tutorId,
      { rating: Number(row._avg.studentRating ?? 0), reviews: row._count.studentRating },
    ])
  );
};

/**
 * Promedio público y número de calificaciones de cada tutor. Un tutor sin
 * calificaciones no aparece.
 */
export const getTutorRatingSummaries = async (
  tutorIds: string[]
): Promise<Map<string, { rating: number; reviews: number }>> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("You must be signed in to perform this action");
  }
  return summarizeTutorRatings(tutorIds);
};

/**
 * Calificación de un tutor para su perfil público, que se ve sin sesión: solo
 * el promedio y el conteo, nunca los comentarios ni quién calificó.
 */
export const getPublicTutorRating = async (
  tutorId: string
): Promise<{ rating: number; reviews: number } | null> =>
  (await summarizeTutorRatings([tutorId])).get(tutorId) ?? null;

function calculateAverage(ratings: number[]): number {
  return ratings.reduce((acc, cur) => acc + cur, 0) / ratings.length;
}
