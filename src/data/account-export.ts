import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { APP_TIME_ZONE_LABEL, formatAppHour } from "@/lib/app-time";
import { getWeeklyRanges } from "@/lib/hour-ranges";
import { getTutorRatingSummaries } from "@/data/ratings";

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const PARTICIPATION_LABELS: Record<string, string> = { joined: "inscrito", left: "salió" };

const OPEN_SESSION_SELECT = {
  id: true,
  startsAt: true,
  duration: true,
  price: true,
  capacity: true,
  topic: true,
  online: true,
  place: true,
  meetingUrl: true,
  status: true,
  cancelReason: true,
  course: { select: { name: true } },
} satisfies Prisma.OpenSessionSelect;

/** Lo que de una tutoría abierta ve cualquiera con sesión. */
const toOpenSession = (
  row: Prisma.OpenSessionGetPayload<{ select: typeof OPEN_SESSION_SELECT }>
) => ({
  id: row.id,
  curso: row.course.name,
  fecha: row.startsAt,
  duracionMinutos: row.duration,
  precioPorPersona: Number(row.price),
  cupo: row.capacity,
  enLinea: row.online,
  lugar: row.place,
  tema: row.topic,
  estado: row.status,
});

const fullName = (person: { firstname: string | null; lastname: string | null }) =>
  `${person.firstname} ${person.lastname}`;

const toRating = (rating: Prisma.Decimal | null) => (rating === null ? null : Number(rating));

/**
 * Copia de los datos personales de la cuenta de la sesión (derechos de acceso y
 * portabilidad). Las claves van en español: el archivo es para la persona.
 *
 * Nunca incluye datos de terceros que la app no le muestra: ni el contacto de la
 * otra persona, ni quién más se unió a una tutoría abierta, ni las calificaciones
 * una por una, ni si alguien la reportó. Tampoco el resultado de sus propios
 * reportes ni las notas de los administradores. Esto último se avisa a todos por
 * igual en `notas`, para no delatar un reporte.
 */
export const getAccountExport = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;

  const user = await db.user.findUnique({
    where: { id: currentUserId },
    select: {
      firstname: true,
      lastname: true,
      username: true,
      email: true,
      emailVerified: true,
      image: true,
      description: true,
      whatsapp: true,
      sessionModality: true,
      createdAt: true,
      passwordChangedAt: true,
      termsAcceptedAt: true,
      termsVersion: true,
      suspendedAt: true,
      suspendedUntil: true,
      suspensionReason: true,
      university: { select: { name: true } },
      tutor_pricing: { select: { duration: true, price: true }, orderBy: { duration: "asc" } },
      tutorCourses: { select: { course: { select: { name: true } } } },
      courseFollows: {
        select: { createdAt: true, course: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
      availabilities: { select: { dayOfWeek: true, timeSlot: true } },
      userAchievements: {
        select: { achievedDate: true, achievement: { select: { name: true, description: true } } },
        orderBy: { achievedDate: "asc" },
      },
      reports: {
        select: {
          sessionId: true,
          openParticipant: {
            select: {
              openSessionId: true,
              studentId: true,
              student: { select: { firstname: true, lastname: true } },
            },
          },
          description: true,
          createdAt: true,
          status: true,
          resolvedAt: true,
        },
        orderBy: { createdAt: "asc" },
      },
      openDismissals: {
        select: {
          openSession: {
            select: { id: true, startsAt: true, course: { select: { name: true } } },
          },
        },
        orderBy: { openSessionId: "asc" },
      },
    },
  });
  if (!user) {
    throw new Error("Account not found.");
  }

  const person = { select: { firstname: true, lastname: true } };
  const [sessions, taughtOpenSessions, participations, mentorAssignments, ratings] = await Promise.all([
    db.individualSession.findMany({
      where: { OR: [{ studentId: currentUserId }, { tutorId: currentUserId }] },
      orderBy: { sessionDateTime: "asc" },
      select: {
        id: true,
        studentId: true,
        sessionDateTime: true,
        createdAt: true,
        duration: true,
        price: true,
        online: true,
        place: true,
        meetingUrl: true,
        topic: true,
        status: true,
        cancelReason: true,
        studentRating: true,
        studentComment: true,
        tutorRating: true,
        tutorComment: true,
        course: { select: { name: true } },
        student: person,
        tutor: person,
      },
    }),
    db.openSession.findMany({
      where: { tutorId: currentUserId },
      orderBy: { startsAt: "asc" },
      select: {
        ...OPEN_SESSION_SELECT,
        createdAt: true,
        canceledAt: true,
        participants: {
          orderBy: { joinedAt: "asc" },
          select: { status: true, tutorRating: true, tutorComment: true, student: person },
        },
      },
    }),
    db.openSessionParticipant.findMany({
      where: { studentId: currentUserId },
      orderBy: { openSession: { startsAt: "asc" } },
      select: {
        status: true,
        joinedAt: true,
        leftAt: true,
        studentRating: true,
        studentComment: true,
        openSession: { select: { ...OPEN_SESSION_SELECT, tutor: person } },
      },
    }),
    user.email
      ? db.mentorAssignment.findMany({
          where: { email: user.email },
          select: { createdAt: true, period: { select: { year: true, term: true } } },
        })
      : [],
    getTutorRatingSummaries([currentUserId]),
  ]);
  const rating = ratings.get(currentUserId);

  return {
    generado: new Date().toISOString(),
    notas: [
      "Las fechas están en formato ISO 8601, en UTC. Los horarios semanales están en hora de Ecuador.",
      "Tu contraseña no se incluye: solo guardamos un hash, que no permite conocerla.",
      "Para proteger a otras personas, no se incluyen sus datos de contacto, las calificaciones y comentarios individuales que hayan dejado, ni los reportes que hayan podido presentar.",
      "De los reportes que hiciste se indica si ya los revisamos, pero no el resultado ni las notas internas de los administradores.",
    ],
    cuenta: {
      nombre: user.firstname,
      apellido: user.lastname,
      usuario: user.username,
      correo: user.email,
      correoVerificado: user.emailVerified,
      universidad: user.university.name,
      creada: user.createdAt,
      ultimoCambioDeContrasena: user.passwordChangedAt,
      terminosAceptados: user.termsAcceptedAt,
      versionDeTerminos: user.termsVersion,
      suspension: user.suspendedAt
        ? {
            desde: user.suspendedAt,
            // Sin fecha final, dura hasta que un administrador la levante.
            hasta: user.suspendedUntil,
            motivo: user.suspensionReason,
          }
        : null,
    },
    perfil: {
      descripcion: user.description,
      whatsapp: user.whatsapp,
      foto: user.image
        ? `${process.env.NEXT_PUBLIC_BLOB_STORAGE_URL}/profile-pictures/${user.image}`
        : null,
      modalidad: user.sessionModality,
    },
    tutor: {
      cursos: user.tutorCourses.map(({ course }) => course.name),
      tarifas: user.tutor_pricing.map(({ duration, price }) => ({
        duracionMinutos: duration,
        precio: Number(price),
      })),
      zonaHoraria: APP_TIME_ZONE_LABEL,
      horarios: getWeeklyRanges(user.availabilities).flatMap(({ dayOfWeek, ranges }) =>
        ranges.map(({ from, to }) => ({
          dia: WEEKDAYS[dayOfWeek],
          desde: formatAppHour(from),
          hasta: formatAppHour(to),
        }))
      ),
      calificacionPromedio: rating?.rating ?? null,
      calificacionesRecibidas: rating?.reviews ?? 0,
    },
    materiasQueSigues: user.courseFollows.map(({ course, createdAt }) => ({
      materia: course.name,
      desde: createdAt,
    })),
    tutorias: sessions.map((row) => {
      const isStudent = row.studentId === currentUserId;
      const other = isStudent ? row.tutor : row.student;
      const ownRating = isStudent ? row.studentRating : row.tutorRating;
      return {
        id: row.id,
        tuPapel: isStudent ? "estudiante" : "tutor",
        otraPersona: fullName(other),
        curso: row.course.name,
        fecha: row.sessionDateTime,
        solicitada: row.createdAt,
        duracionMinutos: row.duration,
        precio: Number(row.price),
        enLinea: row.online,
        lugar: row.place,
        // Como en la app: el enlace solo se entrega con la sesión aceptada.
        enlace: row.status === "accepted" ? row.meetingUrl : null,
        tema: row.topic,
        estado: row.status,
        motivoDeCancelacion: row.cancelReason,
        tuCalificacion: toRating(ownRating),
        tuComentario: isStudent ? row.studentComment : row.tutorComment,
      };
    }),
    tutoriasAbiertasQuePublicaste: taughtOpenSessions.map((row) => ({
      ...toOpenSession(row),
      publicada: row.createdAt,
      cancelada: row.canceledAt,
      motivoDeCancelacion: row.cancelReason,
      enlace: row.meetingUrl,
      inscritos: row.participants.map((participant) => ({
        nombre: fullName(participant.student),
        inscripcion: PARTICIPATION_LABELS[participant.status] ?? participant.status,
        tuCalificacion: toRating(participant.tutorRating),
        tuComentario: participant.tutorComment,
      })),
    })),
    tutoriasAbiertasALasQueTeUniste: participations.map(({ openSession, ...participation }) => {
      // Como en la app: quien salió ya no recibe ni el enlace ni el motivo.
      const isJoined = participation.status === "joined";
      return {
        ...toOpenSession(openSession),
        tutor: fullName(openSession.tutor),
        inscripcion: PARTICIPATION_LABELS[participation.status] ?? participation.status,
        teUniste: participation.joinedAt,
        saliste: participation.leftAt,
        motivoDeCancelacion: isJoined ? openSession.cancelReason : null,
        enlace: isJoined && openSession.status === "published" ? openSession.meetingUrl : null,
        tuCalificacion: toRating(participation.studentRating),
        tuComentario: participation.studentComment,
      };
    }),
    tutoriasAbiertasQueOcultaste: user.openDismissals.map(({ openSession }) => ({
      id: openSession.id,
      curso: openSession.course.name,
      fecha: openSession.startsAt,
    })),
    reportesQueHiciste: user.reports.map(({ openParticipant, ...report }) => ({
      tipo: openParticipant ? "tutoría abierta" : "tutoría individual",
      tutoria: openParticipant ? openParticipant.openSessionId : report.sessionId,
      // En una abierta que publicó, a cuál de los inscritos reportó.
      inscrito:
        openParticipant && openParticipant.studentId !== currentUserId
          ? fullName(openParticipant.student)
          : null,
      descripcion: report.description,
      fecha: report.createdAt,
      // El resultado no se comunica, igual que en el correo que recibe al cerrarse.
      estado: report.status === "open" ? "por revisar" : "revisado",
      revisado: report.resolvedAt,
    })),
    logros: user.userAchievements.map(({ achievement, achievedDate }) => ({
      nombre: achievement.name,
      descripcion: achievement.description,
      fecha: achievedDate,
    })),
    mentorias: mentorAssignments.map(({ period, createdAt }) => ({
      anio: period.year,
      periodo: period.term,
      designada: createdAt,
    })),
  };
};
