import { db } from "@/lib/db"
import { addHours } from "date-fns";
import { auth } from "@/auth";
import type { SessionCalendarEvent } from "@/lib/ics";


export const getStudentSessions = async () => {
    
  const session = await auth();
    if (!session?.user?.id) {
        throw new Error("Unauthorized: no active session.");
    }

    const currentUserId = session.user.id;
    const aDayAgo = addHours(new Date(), -60);
  try {
    
    const sessions = await db.individualSession.findMany({
      where: {
        studentId: currentUserId,
        sessionDateTime: {
          gte: aDayAgo,
        },
      },
      include: {
        tutor: {
          select: {
            firstname: true,
            lastname: true,
            email: true,
            whatsapp: true,
          },
        },
        course: {
          select: {
            name: true,
          },
        },
      },
    });

    return sessions.map((tutoringSession) => ({
      sessionId: tutoringSession.id,
      tutorFullname: `${tutoringSession.tutor.firstname} ${tutoringSession.tutor.lastname}`,
      tutorInitials: `${tutoringSession.tutor.firstname?.charAt(
        0
      )}${tutoringSession.tutor.lastname?.charAt(0)}`,
      tutorEmail:
        tutoringSession.status === "accepted"
       ? tutoringSession.tutor.email || ""
        : "",
      tutorWhatsapp:  
      tutoringSession.status === "accepted" ? tutoringSession.tutor.whatsapp : null,
      status: tutoringSession.status,
      sessionCourse: tutoringSession.course.name,
      rawDateTime: tutoringSession.sessionDateTime,
      //dateString: capitalizeMonth(session.sessionDateTime.toLocaleDateString('es-ES', {day: '2-digit', month: 'short', year: 'numeric'})),
      //timeString: session.sessionDateTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }),
      place: tutoringSession.place || "",
      online: tutoringSession.online,
      // Como el contacto, el enlace solo se entrega con la sesión aceptada.
      meetingUrl:
        tutoringSession.status === "accepted" ? tutoringSession.meetingUrl : null,
      duration: tutoringSession.duration,
      price: Number(tutoringSession.price),
      topic: tutoringSession.topic,
      rate:
        tutoringSession.studentRating !== null 
        ? Number(tutoringSession.studentRating) 
        : null,
    }));
  } catch (error) {
    console.error("Failed to fetch students sessions:", error);
    throw new Error("Unable to fetch students sessions.");
  }
};

export const getTutorSessions = async () => {
  
    const session = await auth();

    if (!session?.user?.id) {
        throw new Error("Unauthorized: no active session.");
    }
    const currentUserId = session.user.id;
    const aDayAgo = addHours(new Date(), -60);

  try {
    const sessions = await db.individualSession.findMany({
      where: {
        tutorId: currentUserId,
        sessionDateTime: {
          gte: aDayAgo,
        },
      },
      include: {
        student: {
          select: {
            firstname: true,
            lastname: true,
            email: true,
            whatsapp: true,
          },
        },
        course: {
          select: {
            name: true,
          },
        },
      },
    });

    return sessions.map((tutoringSession) => ({
      sessionId: tutoringSession.id,
      tutorFullname: `${tutoringSession.student.firstname} ${tutoringSession.student.lastname}`,
      tutorInitials: `${tutoringSession.student.firstname?.charAt(
        0
      )}${tutoringSession.student.lastname?.charAt(0)}`,
      tutorEmail:
        tutoringSession.status === "accepted"
        ? tutoringSession.student.email || ""
        : "",
      studentWhatsapp:
        tutoringSession.status === "accepted" ? tutoringSession.student.whatsapp : null,
      status: tutoringSession.status,
      sessionCourse: tutoringSession.course.name,
      rawDateTime: tutoringSession.sessionDateTime,
      place: tutoringSession.place || "",
      online: tutoringSession.online,
      // Como el contacto, el enlace solo se entrega con la sesión aceptada.
      meetingUrl:
        tutoringSession.status === "accepted" ? tutoringSession.meetingUrl : null,
      duration: tutoringSession.duration,
      price: Number(tutoringSession.price),
      topic: tutoringSession.topic,
      rate: tutoringSession.tutorRating !== null ? Number(tutoringSession.tutorRating) : null,
    }));
  } catch (error) {
    console.error("Failed to fetch tutor sessions:", error);
    throw new Error("Unable to fetch tutor sessions.");
  }
};
/**
 * Resumen de una solicitud para la pantalla de confirmación. Solo la ve el
 * estudiante que la hizo; los datos de contacto del tutor no se incluyen
 * porque la sesión todavía no está aceptada.
 */
export const getRequestSummary = async (id: number) => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }

  return db.individualSession.findFirst({
    where: { id, studentId: session.user.id },
    select: {
      id: true,
      status: true,
      sessionDateTime: true,
      duration: true,
      price: true,
      place: true,
      online: true,
      topic: true,
      course: { select: { name: true } },
      tutor: { select: { firstname: true, lastname: true } },
    },
  });
};

/**
 * Evento de calendario de una sesión aceptada, para cualquiera de sus dos
 * participantes. `null` si la sesión no existe, no es suya o no está aceptada.
 */
export const getSessionCalendarEvent = async (
  id: number
): Promise<SessionCalendarEvent | null> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }

  const row = await db.individualSession.findFirst({
    where: {
      id,
      status: "accepted",
      OR: [{ studentId: currentUserId }, { tutorId: currentUserId }],
    },
    select: {
      id: true,
      studentId: true,
      sessionDateTime: true,
      duration: true,
      topic: true,
      online: true,
      place: true,
      meetingUrl: true,
      course: { select: { name: true } },
      student: { select: { firstname: true, lastname: true } },
      tutor: { select: { firstname: true, lastname: true } },
    },
  });
  if (!row) {
    return null;
  }

  // El evento nombra a la otra persona.
  const other = row.studentId === currentUserId ? row.tutor : row.student;
  return {
    sessionId: row.id,
    start: row.sessionDateTime,
    durationMinutes: row.duration,
    courseName: row.course.name,
    withName: `${other.firstname} ${other.lastname}`,
    topic: row.topic,
    online: row.online,
    place: row.place,
    meetingUrl: row.meetingUrl,
  };
};
