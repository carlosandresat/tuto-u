import { db } from "@/lib/db"
import { addHours } from "date-fns";
import { auth } from "@/auth";
import type { SessionCalendarEvent } from "@/lib/ics";
import { getRatingWindowStart, hasSessionEnded } from "@/lib/session-status";

/** Horas que una sesión sigue en las tarjetas del inicio después de empezar. */
const CARD_VISIBLE_HOURS = 60;

/** El reporte del usuario sobre la sesión, si lo hizo; el de la otra persona no se le muestra. */
const ownReport = (userId: string) => ({
  where: { reporterId: userId },
  select: { id: true },
  take: 1,
});


export const getStudentSessions = async () => {
    
  const session = await auth();
    if (!session?.user?.id) {
        throw new Error("Unauthorized: no active session.");
    }

    const currentUserId = session.user.id;
    const cardsSince = addHours(new Date(), -CARD_VISIBLE_HOURS);
  try {
    
    const sessions = await db.individualSession.findMany({
      where: {
        studentId: currentUserId,
        sessionDateTime: {
          gte: cardsSince,
        },
      },
      // Sin orden fijo, Postgres mueve de sitio la tarjeta que se acaba de actualizar.
      orderBy: { id: "asc" },
      include: {
        reports: ownReport(currentUserId),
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
      courseId: tutoringSession.courseId,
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
      reported: tutoringSession.reports.length > 0,
      cancelReason:
        tutoringSession.status === "canceled" ? tutoringSession.cancelReason : null,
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
    const cardsSince = addHours(new Date(), -CARD_VISIBLE_HOURS);

  try {
    const sessions = await db.individualSession.findMany({
      where: {
        tutorId: currentUserId,
        sessionDateTime: {
          gte: cardsSince,
        },
      },
      orderBy: { id: "asc" },
      include: {
        reports: ownReport(currentUserId),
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
      reported: tutoringSession.reports.length > 0,
      cancelReason:
        tutoringSession.status === "canceled" ? tutoringSession.cancelReason : null,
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
      course: { select: { id: true, name: true } },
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

export type PendingRating = {
  sessionId: number;
  /** Papel del usuario en la sesión: decide qué calificación le falta. */
  role: "student" | "tutor";
  /** La otra persona de la sesión. */
  withName: string;
  courseName: string;
  sessionDateTime: Date;
};

/**
 * Tutorías terminadas que el usuario todavía no califica, de la más reciente a
 * la más antigua. Cuenta las que empezaron en los últimos `RATING_PROMPT_DAYS`
 * días (el mismo plazo que aplican `rateSession` y `reportSession`), como estudiante o como
 * tutor. Quien reportó ya no califica, aunque el reporte resulte infundado y su nota vuelva a `null`.
 */
export const getPendingRatings = async (): Promise<PendingRating[]> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;
  const now = new Date();

  const rows = await db.individualSession.findMany({
    where: {
      status: "accepted",
      sessionDateTime: { lt: now, gte: getRatingWindowStart(now) },
      OR: [
        { studentId: currentUserId, studentRating: null },
        { tutorId: currentUserId, tutorRating: null },
      ],
      reports: { none: { reporterId: currentUserId } },
    },
    orderBy: { sessionDateTime: "desc" },
    select: {
      id: true,
      studentId: true,
      sessionDateTime: true,
      duration: true,
      course: { select: { name: true } },
      student: { select: { firstname: true, lastname: true } },
      tutor: { select: { firstname: true, lastname: true } },
    },
  });

  // Solo las que ya terminaron: se pide calificar al final, no a mitad de la tutoría.
  return rows
    .filter((row) => hasSessionEnded(row.sessionDateTime, row.duration, now))
    .map((row) => {
      const isStudent = row.studentId === currentUserId;
      const other = isStudent ? row.tutor : row.student;
      return {
        sessionId: row.id,
        role: isStudent ? "student" : "tutor",
        withName: `${other.firstname} ${other.lastname}`,
        courseName: row.course.name,
        sessionDateTime: row.sessionDateTime,
      };
    });
};
