"use server";

import { db } from "@/lib/db";
import { newSessionTutorNotificationEmail } from "@/lib/mail";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import { IndividualSessionActionSchema } from "@/schemas";
import { getActiveMentorIds, resolveSessionPrice } from "@/lib/mentors";
import { isSlotDeclared, slotCandidates } from "@/lib/tutor-availability";
import { allowsSessionMode, modalityMismatchMessage } from "@/lib/session-modality";

export const getAvailableTutors = async (
  courseId: number,
  dayOfWeek: number,
  timeSlot: number
) => {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;

  try {
    const tutors = await db.tutorCourse.findMany({
      where: {
        courseId: courseId,
        // Nadie se ve a sí mismo como tutor disponible.
        tutorId: { not: currentUserId },
        tutor: {
          availabilities: {
            some: { OR: slotCandidates({ dayOfWeek, timeSlot }) },
          },
        },
      },
      select: {
        tutorId: true,
        tutor: {
          select: {
            firstname: true,
            lastname: true,
            id: true,
            description: true,
            image: true,
            sessionModality: true,
            tutor_pricing: {
              select: {
                duration: true,
                price: true,
              },
            },
          },
        },
      },
    });
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: { isLeveling: true },
    });
    const mentorIds = await getActiveMentorIds(tutors.map((t) => t.tutor.id));

    return tutors.map((tutorCourse) => {
      const isMentor = mentorIds.has(tutorCourse.tutor.id);
      // Solo informativo: el precio real lo vuelve a decidir resolveSessionPrice
      // al crear la sesión.
      const isFree = isMentor && !!course?.isLeveling;
      return {
        id: tutorCourse.tutor.id,
        name: `${tutorCourse.tutor.firstname} ${tutorCourse.tutor.lastname}`,
        nameInitials: `${tutorCourse.tutor.firstname?.charAt(
          0
        )}${tutorCourse.tutor.lastname?.charAt(0)}`,
        image: tutorCourse.tutor.image,
        pricing: tutorCourse.tutor.tutor_pricing.map((config) => ({
          duration: config.duration,
          price: isFree ? "0.00" : config.price.toNumber().toFixed(2), // Ensure the price is returned as a number, if necessary
        })),
        description: tutorCourse.tutor.description,
        sessionModality: tutorCourse.tutor.sessionModality,
        isMentor,
      };
    });
  } catch (error) {
    console.error("Failed to fetch available tutors:", error);
    throw new Error("Unable to fetch available tutors.");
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

  try {
    // Nada de lo que elige el navegador se da por bueno: el tutor debe dar el
    // curso, aceptar la modalidad pedida y tener declarado ese horario.
    const teachesCourse = await db.tutorCourse.findFirst({
      where: { tutorId, courseId },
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

    if (!(await isSlotDeclared(tutorId, sessionDateTime))) {
      return { error_message: "El tutor no tiene disponibilidad en el horario elegido" };
    }

    const duplicate = await db.individualSession.findFirst({
      where: {
        studentId: currentUserId,
        tutorId,
        sessionDateTime: new Date(sessionDateTime),
        status: { in: ["requested", "accepted"] },
      },
      select: { id: true },
    });
    if (duplicate) {
      return {
        error_message: "Ya tienes una solicitud con este tutor para ese mismo horario",
      };
    }

    // El precio lo decide el servidor (regla de mentores incluida); el `price`
    // que manda el cliente se ignora a propósito.
    const pricing = await resolveSessionPrice({ tutorId, courseId, duration });

    if ("error" in pricing) {
      return { error_message: pricing.error };
    }

    await db.individualSession.create({
      data: { studentId: currentUserId,
        tutorId,
        courseId,
        sessionDateTime,
        duration,
        // Un solo valor para las sesiones virtuales, venga lo que venga del cliente.
        place: online ? "Virtual" : place,
        online,
        topic,
        price: pricing.price,
         status: "requested" },
    });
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
  redirect("/home");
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
