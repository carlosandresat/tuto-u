import { auth } from "@/auth";
import { db } from "@/lib/db";
import { activeAccountWhere } from "@/lib/account-status";
import { isActiveMentor } from "@/lib/mentors";
import { getBusyIntervalsForBooking, listFreeSlots } from "@/lib/tutor-availability";
import { getPublicTutorRating, getTutorRatingSummaries } from "@/data/ratings";

const NOT_FOUND_NAME = "Usuario no encontrado";

/**
 * Sin sesión solo se ve el perfil de quien da tutorías. A los demás se responde
 * `requiresSession`, también si el usuario no existe: así la respuesta no
 * revela quién tiene una cuenta.
 */
export const getUserProfile = async (username: string) => {
    const session = await auth();
    const isSignedIn = !!session?.user?.id;
    try{
        const user = await db.user.findFirst ({
            where: { username, ...activeAccountWhere() },
            include: {
                tutorCourses: {
                    include: {
                        course: true,
                    },
                },
                tutor_pricing: true,
                availabilities: true,
            },
        });
        if (!isSignedIn && !user?.tutorCourses.length) {
            return {error: "Inicia sesión para ver este perfil", requiresSession: true}
        }
        if (!user) {
            return {error: "No se encontró el usuario", requiresSession: false}
        }
        // Ruta pública: solo se expone el booleano, nunca el correo, y de las
        // calificaciones solo el promedio y el conteo.
        const [isMentor, rating] = await Promise.all([
            isActiveMentor(user.id),
            getPublicTutorRating(user.id),
        ]);
        return {
            name: `${user.firstname} ${user.lastname}`,
            isMentor,
            rating,
            sessionModality: user.sessionModality,
            description: user.description,
            profilePic: user.image || "photos/placeholder.jpg",
            courses: user.tutorCourses.map((tc) => ({
                name: tc.course.name,
            })),
            pricing: user.tutor_pricing.map((p) => ({
                duration: `${p.duration/ 60}h`,
                price: Number(p.price),
            })),
            availability: user.availabilities.map((a) =>({
                dayOfWeek: a.dayOfWeek,
                timeSlot: a.timeSlot,
            })),
        };
    } catch (error) {
        console.error ("Failed to fetch User Profile", error);
        throw new Error ("Unable to fetch User Profile");
    }
};

/** Nombre para el título de la página, con la misma regla que `getUserProfile`. */
export const getUserNameByUsername = async (username: string) => {
  const session = await auth();
  try {
    const user = await db.user.findFirst({
      where: {
        username,
        ...activeAccountWhere(),
        ...(session?.user?.id ? {} : { tutorCourses: { some: {} } }),
      },
      select: {
        firstname: true,
        lastname: true,
      },
    });

    if (!user) {
      return NOT_FOUND_NAME;
    }

    return `${user.firstname} ${user.lastname}`;
  } catch (error) {
    console.error("Failed to fetch user profile:", error);
    return NOT_FOUND_NAME;
  }
};

export const getTutorFormData = async (username: string) => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }

  try {
    const user = await db.user.findFirst({
      where: { username, ...activeAccountWhere() },
      include: {
        tutorCourses: {
          include: {
            course: true,
          },
        },
        availabilities: true,
        tutor_pricing: true,
      },
    });

    if (!user) {
      return null;
    }

    const now = new Date();
    const [busy, ratings, isMentor] = await Promise.all([
      getBusyIntervalsForBooking([user.id], now),
      getTutorRatingSummaries([user.id]),
      isActiveMentor(user.id),
    ]);
    const freeSlots = listFreeSlots({
      availability: user.availabilities,
      durations: user.tutor_pricing.map((p) => p.duration),
      busy: busy.get(user.id) ?? [],
      now,
    });
    const summary = ratings.get(user.id);

    return {
      tutorId: user.id,
      name: `${user.firstname} ${user.lastname}`,
      isMentor,
      image: user.image,
      description: user.description,
      rating: summary?.rating ?? null,
      reviews: summary?.reviews ?? 0,
      sessionModality: user.sessionModality,
      courses: user.tutorCourses.map((tc) => ({
        id: tc.course.id,
        course: tc.course.name,
        isLeveling: tc.course.isLeveling,
      })),
      /** Horas de inicio libres (ISO UTC) de los próximos días y las duraciones que caben. */
      freeSlots: freeSlots.map(({ start, durations }) => ({
        start: start.toISOString(),
        durations,
      })),
      pricing: user.tutor_pricing.map((p) => ({
        duration: p.duration,
        price: Number(p.price),
      })),
    };
  } catch (error) {
    console.error("Failed to fetch tutor form data:", error);
    throw new Error("Unable to fetch tutor form data.");
  }
};