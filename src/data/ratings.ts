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

/**
 * La misma regla para las inscripciones de una tutoría abierta. Cada una lleva su
 * nota y sus reportes: reportar una no quita del promedio a las demás.
 */
const countedParticipationWhere = (
  ratingField: "studentRating" | "tutorRating"
): Prisma.OpenSessionParticipantWhereInput => ({
  ...(ratingField === "studentRating"
    ? { studentRating: { not: null } }
    : { tutorRating: { not: null } }),
  status: "joined",
  openSession: { status: "published", startsAt: { lt: new Date() } },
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
        // En `AND` porque `activeAccountWhere` ya trae su propio `OR`.
        AND: [
          activeAccountWhere(),
          {
            OR: [
              { tutorSessions: { some: countedSessionWhere("studentRating") } },
              {
                openSessions: {
                  some: { participants: { some: countedParticipationWhere("studentRating") } },
                },
              },
            ],
          },
        ],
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
        openSessions: {
          where: { participants: { some: countedParticipationWhere("studentRating") } },
          select: {
            participants: {
              where: countedParticipationWhere("studentRating"),
              select: { studentRating: true },
            },
          },
        },
      },
    });

    const mentorIds = await getActiveMentorIds(ratedTutors.map((tutor) => tutor.id));

    // Map through the tutors to calculate the average rating and count reviews
    const tutorsWithRatings = ratedTutors
      .map((tutor) => {
        const ratings = [
          ...tutor.tutorSessions,
          ...tutor.openSessions.flatMap(({ participants }) => participants),
        ].map(({ studentRating }) => Number(studentRating));
        return {
          id: tutor.id,
          tutor: `${tutor.firstname} ${tutor.lastname}`,
          isMentor: mentorIds.has(tutor.id),
          pic_url: tutor.image,
          rating: calculateAverage(ratings),
          nreviews: ratings.length,
        };
      })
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
        AND: [
          activeAccountWhere(),
          {
            OR: [
              { studentSessions: { some: countedSessionWhere("tutorRating") } },
              { openParticipations: { some: countedParticipationWhere("tutorRating") } },
            ],
          },
        ],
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
        openParticipations: {
          where: countedParticipationWhere("tutorRating"),
          select: { tutorRating: true },
        },
      },
    });

    // Map through the tutors to calculate the average rating and count reviews
    const studentsWithRatings = ratedStudents
      .map((student) => {
        const ratings = [...student.studentSessions, ...student.openParticipations].map(
          ({ tutorRating }) => Number(tutorRating)
        );
        return {
          id: student.id,
          student: `${student.firstname} ${student.lastname}`,
          pic_url: student.image,
          rating: calculateAverage(ratings),
          nreviews: ratings.length,
        };
      })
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

  const [individual, participations] = await Promise.all([
    db.individualSession.groupBy({
      by: ["tutorId"],
      where: { tutorId: { in: tutorIds }, ...countedSessionWhere("studentRating") },
      _sum: { studentRating: true },
      _count: { studentRating: true },
    }),
    // El tutor está en la sesión, no en la inscripción: Prisma no agrupa por él.
    db.openSessionParticipant.findMany({
      where: {
        AND: [
          countedParticipationWhere("studentRating"),
          { openSession: { tutorId: { in: tutorIds } } },
        ],
      },
      select: { studentRating: true, openSession: { select: { tutorId: true } } },
    }),
  ]);

  // Suma y cantidad de notas de las dos fuentes, no el promedio de dos promedios.
  const totals = new Map<string, { sum: number; reviews: number }>();
  const add = (tutorId: string, sum: number, reviews: number) => {
    const total = totals.get(tutorId) ?? { sum: 0, reviews: 0 };
    totals.set(tutorId, { sum: total.sum + sum, reviews: total.reviews + reviews });
  };
  for (const row of individual) {
    add(row.tutorId, Number(row._sum.studentRating), row._count.studentRating);
  }
  for (const row of participations) {
    add(row.openSession.tutorId, Number(row.studentRating), 1);
  }

  return new Map(
    Array.from(totals, ([tutorId, { sum, reviews }]) => [
      tutorId,
      { rating: sum / reviews, reviews },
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
