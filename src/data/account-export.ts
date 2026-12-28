import { auth } from "@/auth";
import { db } from "@/lib/db";
import { APP_TIME_ZONE_LABEL, formatAppHour } from "@/lib/app-time";
import { getWeeklyRanges } from "@/lib/hour-ranges";
import { getTutorRatingSummaries } from "@/data/ratings";

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/**
 * Copia de los datos personales de la cuenta de la sesión (derechos de acceso y
 * portabilidad). Las claves van en español: el archivo es para la persona.
 *
 * Nunca incluye datos de terceros que la app no le muestra: ni el contacto de la
 * otra persona, ni las calificaciones una por una, ni si alguien la reportó.
 * Esto último se avisa a todos por igual en `notas`, para no delatar un reporte.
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
        select: { sessionId: true, description: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!user) {
    throw new Error("Account not found.");
  }

  const person = { select: { firstname: true, lastname: true } };
  const [sessions, mentorAssignments, ratings] = await Promise.all([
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
        studentRating: true,
        studentComment: true,
        tutorRating: true,
        tutorComment: true,
        course: { select: { name: true } },
        student: person,
        tutor: person,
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
        otraPersona: `${other.firstname} ${other.lastname}`,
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
        tuCalificacion: ownRating === null ? null : Number(ownRating),
        tuComentario: isStudent ? row.studentComment : row.tutorComment,
      };
    }),
    reportesQueHiciste: user.reports.map((report) => ({
      tutoria: report.sessionId,
      descripcion: report.description,
      fecha: report.createdAt,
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
