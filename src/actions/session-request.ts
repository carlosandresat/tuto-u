"use server";

import { db } from "@/lib/db";
import { newSessionTutorNotificationEmail } from "@/lib/mail";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { activeAccountWhere } from "@/lib/account-status";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import { IndividualSessionActionSchema } from "@/schemas";
import { getActiveMentorIds, resolveSessionPrice } from "@/lib/mentors";
import {
  getBusyIntervalsForBooking,
  getDeclaredMinutes,
  hasAcceptedConflict,
  listFreeSlots,
} from "@/lib/tutor-availability";
import { withTutorScheduleLock } from "@/lib/tutor-schedule-lock";
import { getTutorRatingSummaries } from "@/data/ratings";
import type { CourseSlots, FreeSlot, TutorOption } from "@/lib/slot-groups";
import { allowsSessionMode, modalityMismatchMessage } from "@/lib/session-modality";

/**
 * Horarios libres de los próximos BOOKING_HORIZON_DAYS días para un curso, con
 * los tutores que lo dan. Solo aparecen los tutores con precios configurados y
 * al menos un horario libre donde quepa una de sus duraciones; nadie se ve a sí mismo como tutor.
 */
export const getCourseSlots = async (courseId: number): Promise<CourseSlots> => {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;

  if (!Number.isInteger(courseId) || courseId <= 0) {
    throw new Error("Invalid course.");
  }

  try {
    const now = new Date();

    const rows = await db.tutorCourse.findMany({
      where: {
        courseId,
        tutorId: { not: currentUserId },
        tutor: {
          ...activeAccountWhere(now),
          availabilities: { some: {} },
          tutor_pricing: { some: {} },
        },
      },
      select: {
        tutor: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            description: true,
            image: true,
            sessionModality: true,
            tutor_pricing: {
              select: { duration: true, price: true },
              orderBy: { duration: "asc" },
            },
            availabilities: { select: { dayOfWeek: true, timeSlot: true } },
          },
        },
      },
    });
    const tutorIds = rows.map((row) => row.tutor.id);
    if (tutorIds.length === 0) {
      return { tutors: [], slots: [] };
    }

    const [course, mentorIds, ratings, busy] = await Promise.all([
      db.course.findUnique({ where: { id: courseId }, select: { isLeveling: true } }),
      getActiveMentorIds(tutorIds),
      getTutorRatingSummaries(tutorIds),
      getBusyIntervalsForBooking(tutorIds, now),
    ]);

    const tutorsBySlot = new Map<string, FreeSlot["tutors"]>();
    const tutors: TutorOption[] = [];

    for (const { tutor } of rows) {
      const free = listFreeSlots({
        availability: tutor.availabilities,
        durations: tutor.tutor_pricing.map((config) => config.duration),
        busy: busy.get(tutor.id) ?? [],
        now,
      });
      if (free.length === 0) continue;

      for (const { start, durations } of free) {
        const key = start.toISOString();
        tutorsBySlot.set(key, [...(tutorsBySlot.get(key) ?? []), { id: tutor.id, durations }]);
      }

      const isMentor = mentorIds.has(tutor.id);
      // Solo informativo: el precio real lo vuelve a decidir resolveSessionPrice
      // al crear la sesión.
      const isFree = isMentor && !!course?.isLeveling;
      const summary = ratings.get(tutor.id);
      tutors.push({
        id: tutor.id,
        name: `${tutor.firstname} ${tutor.lastname}`,
        nameInitials: `${tutor.firstname?.charAt(0) ?? ""}${tutor.lastname?.charAt(0) ?? ""}`,
        image: tutor.image,
        description: tutor.description,
        sessionModality: tutor.sessionModality,
        isMentor,
        pricing: tutor.tutor_pricing.map((config) => ({
          duration: config.duration,
          price: isFree ? "0.00" : config.price.toNumber().toFixed(2),
        })),
        rating: summary?.rating ?? null,
        reviews: summary?.reviews ?? 0,
      });
    }

    const slots = Array.from(tutorsBySlot.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([start, freeTutors]) => ({ start, tutors: freeTutors }));

    return { tutors, slots };
  } catch (error) {
    console.error("Failed to fetch course slots:", error);
    throw new Error("Unable to fetch course slots.");
  }
};

export const requestIndividualSession = async (data: {
  studentId: string;
  tutorId: string;
  courseId: number;
  sessionDateTime: string;
  duration: number;
  price: number;
  place: string;
  online: boolean;
  topic: string;
}) => {
  const session = await auth();

  if (!session?.user?.id) {
    return {error: "Usuario NO AUTORIZADO"}
  }

  const currentUserId = session.user.id;
  const validatedFields = IndividualSessionActionSchema.safeParse(data);

  if (!validatedFields.success) {
    return {
      error_message: validatedFields.error.issues[0]?.message ?? "Campos Inválidos",
    };
  }

  const { tutorId, courseId, sessionDateTime, duration, place, online,
    topic  } = validatedFields.data;

  if (tutorId === currentUserId) {
    return { error_message: "No puedes solicitarte una tutoría a ti mismo" };
  }

  let createdId: number;
  try {
    // El precio lo decide el servidor (regla de mentores incluida); el `price`
    // que manda el cliente se ignora a propósito. Se busca antes del candado
    // porque no usa su transacción; su error se devuelve después de los demás.
    const pricing = await resolveSessionPrice({ tutorId, courseId, duration });

    // Comprobar y crear van juntos bajo el candado del tutor: un doble envío, una
    // aceptación simultánea o una cuenta que se elimina en ese instante no se
    // cuelan entre un paso y el otro.
    const start = new Date(sessionDateTime);
    const result = await withTutorScheduleLock(tutorId, async (tx) => {
      // Nada de lo que elige el navegador se da por bueno: el tutor debe dar el
      // curso, aceptar la modalidad y tener declarado todo ese horario. Una cuenta
      // eliminada o suspendida responde igual que quien no da el curso: el
      // estudiante no debe enterarse de una suspensión.
      const teachesCourse = await tx.tutorCourse.findFirst({
        where: { tutorId, courseId, tutor: activeAccountWhere() },
        select: { id: true, tutor: { select: { sessionModality: true } } },
      });
      if (!teachesCourse) {
        return { error_message: "Este tutor no ofrece tutorías para el curso elegido" };
      }

      // Se rechaza, no se corrige: el formulario ya fija la modalidad del tutor.
      const { sessionModality } = teachesCourse.tutor;
      if (!allowsSessionMode(sessionModality, online)) {
        return { error_message: modalityMismatchMessage(sessionModality) };
      }

      const declaredMinutes = await getDeclaredMinutes(tutorId, start, tx);
      if (declaredMinutes === 0) {
        return { error_message: "El tutor no tiene disponibilidad en el horario elegido" };
      }
      if (duration > declaredMinutes) {
        return {
          error_message:
            "La tutoría terminaría fuera del horario disponible del tutor. Elige una duración más corta u otra hora de inicio",
        };
      }

      if ("error" in pricing) {
        return { error_message: pricing.error };
      }

      const duplicate = await tx.individualSession.findFirst({
        where: {
          studentId: currentUserId,
          tutorId,
          sessionDateTime: start,
          status: { in: ["requested", "accepted"] },
        },
        select: { id: true },
      });
      if (duplicate) {
        return {
          error_message: "Ya tienes una solicitud con este tutor para ese mismo horario",
        };
      }

      if (await hasAcceptedConflict(tutorId, start, duration, tx)) {
        return { error_message: "El tutor ya tiene otra tutoría en ese horario" };
      }

      return tx.individualSession.create({
        data: {
          studentId: currentUserId,
          tutorId,
          courseId,
          sessionDateTime: start,
          duration,
          // Un solo valor para las sesiones virtuales, venga lo que venga del cliente.
          place: online ? "Virtual" : place,
          online,
          topic,
          price: pricing.price,
          status: "requested",
        },
        select: { id: true },
      });
    });

    if ("error_message" in result) {
      return { error_message: result.error_message };
    }
    createdId = result.id;
  } catch (error) {
    console.error("Failed to create individual session:", error);
    return {
      error_message:
        "Hubo un error en el sistema. Contacta con los administradores por favor",
    };
  }

  // La sesión ya existe: si el aviso al tutor falla, se registra y la solicitud
  // se confirma igual (el tutor la verá en su panel).
  try {
    const tutor = await db.user.findUnique({
      where: { id: tutorId },
      select: { email: true, firstname: true },
    });
    if (tutor?.email) {
      const sent = await newSessionTutorNotificationEmail(
        tutor.email,
        tutor.firstname,
        topic,
        sessionDateTime
      );
      if (!sent.ok) {
        console.error("Tutor notification email was not sent:", sent.error);
      }
    }
  } catch (error) {
    console.error("Failed to notify tutor of new session:", error);
  }

  revalidatePath("/home");
  redirect(`/request/${createdId}`);
};

export const addNarcissismAchievement = async () => {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;
  try {
    const existingAchievement = await db.userAchievement.findFirst({
      where: {
        userId: currentUserId,
        achievementId: ACHIEVEMENT_IDS.NARCISSISM,
      },
    });

    if (existingAchievement) {
      return { message: "¿Otra vez? Ya te ganaste el logro por intentar esto" };
    } else {
      await db.userAchievement.create({
        data: {
          userId: currentUserId,
          achievementId: ACHIEVEMENT_IDS.NARCISSISM,
        },
      });
      return {
        message:
          "¿Enserio intentaste eso? ¿Solicitarte a ti mismo? Acabas de ganar el logro 'Narcisista por Excelencia'. Revísalo en tu perfil",
      };
    }
  } catch (error) {
    console.error("Failed to grant narcissism achievement:", error);
    return {
      error_message:
        "Hubo un error en el sistema. Contacta con los administradores por favor",
    };
  }
};
