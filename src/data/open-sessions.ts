import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/auth";
import { activeAccountWhere, isSuspended } from "@/lib/account-status";
import { db } from "@/lib/db";
import { getFeedback, type AttendeeFeedback, type Feedback } from "@/lib/feedback-rules";
import { openSessionIcsUid, type OpenSessionCalendarEvent } from "@/lib/ics";
import { isActiveMentor } from "@/lib/mentors";
import {
  getHomeVisibleSince,
  getJoinCutoff,
  getOpenSessionState,
  type OpenSessionState,
} from "@/lib/open-session-rules";
import type { SessionModality } from "@/lib/session-modality";

/**
 * Lo que ve cualquiera con sesión. Aquí no van el enlace de la videollamada, los
 * contactos ni los nombres de los inscritos: cada función que los devuelve los
 * añade aparte, después de comprobar a quién se los da.
 */
export type OpenSessionListing = {
  id: number;
  courseId: number;
  courseName: string;
  topic: string;
  tutorName: string;
  /** Para enlazar su perfil; `null` si la cuenta ya no lo muestra. */
  tutorUsername: string | null;
  startsAt: Date;
  /** Minutos. */
  duration: number;
  /** Por persona. */
  price: number;
  online: boolean;
  /** `null` si es online o si el tutor eliminó su cuenta. */
  place: string | null;
  capacity: number;
  seatsLeft: number;
  state: OpenSessionState;
};

export type OpenSessionForViewer = OpenSessionListing & {
  /** Papel de quien mira. */
  viewer: "none" | "joined" | "tutor";
};

export type OpenSessionContact = {
  name: string;
  email: string | null;
  whatsapp: string | null;
};

export type JoinedOpenSession = OpenSessionListing & {
  /** Inscripción de quien mira. */
  participantId: number;
  /** Lo que opinó del tutor. `null` si la sesión no ha empezado o se canceló. */
  feedback: Feedback | null;
  /** `null` si el tutor la canceló. */
  tutorContact: OpenSessionContact | null;
  meetingUrl: string | null;
  cancelReason: string | null;
};

export type TaughtOpenSession = OpenSessionListing & {
  meetingUrl: string | null;
  attendees: (OpenSessionContact & AttendeeFeedback)[];
  /** Nombres de quienes se unieron y salieron, sin su contacto. */
  leftNames: string[];
};

const tutorSelect = {
  firstname: true,
  lastname: true,
  username: true,
  deletedAt: true,
  suspendedAt: true,
  suspendedUntil: true,
} satisfies Prisma.UserSelect;

const listingSelect = {
  id: true,
  courseId: true,
  topic: true,
  startsAt: true,
  duration: true,
  price: true,
  online: true,
  place: true,
  capacity: true,
  status: true,
  course: { select: { name: true } },
  tutor: { select: tutorSelect },
  _count: { select: { participants: { where: { status: "joined" } } } },
} satisfies Prisma.OpenSessionSelect;

type ListingRow = Prisma.OpenSessionGetPayload<{ select: typeof listingSelect }>;

const fullName = (person: { firstname: string | null; lastname: string | null }) =>
  `${person.firstname ?? ""} ${person.lastname ?? ""}`.trim();

const toListing = (row: ListingRow, now: Date): OpenSessionListing => {
  const joinedCount = row._count.participants;
  return {
    id: row.id,
    courseId: row.courseId,
    courseName: row.course.name,
    topic: row.topic,
    tutorName: fullName(row.tutor),
    tutorUsername:
      row.tutor.deletedAt || isSuspended(row.tutor, now) ? null : row.tutor.username,
    startsAt: row.startsAt,
    duration: row.duration,
    price: Number(row.price),
    online: row.online,
    place: row.online ? null : row.place,
    capacity: row.capacity,
    seatsLeft: Math.max(0, row.capacity - joinedCount),
    state: getOpenSessionState({ ...row, joinedCount }, now),
  };
};

/** Solo el reporte propio: que la otra persona reportó no se le dice a nadie. */
const ownReport = (userId: string) =>
  ({ where: { reporterId: userId }, select: { id: true }, take: 1 }) as const;

const toFeedback = (
  row: { startsAt: Date; duration: number },
  rating: Prisma.Decimal | null,
  reports: unknown[],
  now: Date
) =>
  getFeedback(
    {
      startsAt: row.startsAt,
      duration: row.duration,
      ownRating: rating === null ? null : Number(rating),
      reported: reports.length > 0,
    },
    now
  );

const requireUserId = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  return session.user.id;
};

/**
 * Tutorías abiertas publicadas que todavía no empiezan, de la más próxima a la más
 * lejana, también las llenas y las que ya cerraron su inscripción. Las de un tutor
 * suspendido o eliminado solo las ve quien ya está inscrito.
 */
export const getUpcomingOpenSessions = async (): Promise<OpenSessionForViewer[]> => {
  const currentUserId = await requireUserId();
  const now = new Date();

  const rows = await db.openSession.findMany({
    where: {
      status: "published",
      startsAt: { gt: now },
      OR: [
        { tutor: activeAccountWhere(now) },
        { participants: { some: { studentId: currentUserId, status: "joined" } } },
      ],
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: {
      ...listingSelect,
      tutorId: true,
      // Solo la propia inscripción: las demás no salen de la base.
      participants: {
        where: { studentId: currentUserId, status: "joined" },
        select: { id: true },
      },
    },
  });

  return rows.map((row) => ({
    ...toListing(row, now),
    viewer:
      row.tutorId === currentUserId ? "tutor" : row.participants.length > 0 ? "joined" : "none",
  }));
};

/** Cuántas de una materia admiten todavía a la persona de la sesión. */
export const countJoinableOpenSessions = async (courseId: number): Promise<number> => {
  const sessions = await getUpcomingOpenSessions();
  return sessions.filter(
    (row) => row.courseId === courseId && row.state === "open" && row.viewer === "none"
  ).length;
};

/**
 * Las que se ofrecen en «Materias que sigues»: con cupo e inscripción abierta, sin
 * las propias, aquellas en las que ya está ni las que cerró con ✕.
 */
export const getFollowedOpenSessions = async (): Promise<OpenSessionListing[]> => {
  const currentUserId = await requireUserId();
  const now = new Date();

  const rows = await db.openSession.findMany({
    where: {
      status: "published",
      startsAt: { gt: getJoinCutoff(now) },
      tutorId: { not: currentUserId },
      tutor: activeAccountWhere(now),
      course: { follows: { some: { userId: currentUserId } } },
      participants: { none: { studentId: currentUserId, status: "joined" } },
      dismissals: { none: { userId: currentUserId } },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: listingSelect,
  });

  return rows.map((row) => toListing(row, now)).filter((row) => row.state === "open");
};

/** Las que publicó la persona de la sesión, con sus inscritos. Solo ella los ve. */
export const getTaughtOpenSessions = async (): Promise<TaughtOpenSession[]> => {
  const currentUserId = await requireUserId();
  const now = new Date();

  const rows = await db.openSession.findMany({
    where: {
      tutorId: currentUserId,
      status: "published",
      startsAt: { gte: getHomeVisibleSince(now) },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: {
      ...listingSelect,
      meetingUrl: true,
      participants: {
        orderBy: { joinedAt: "asc" },
        select: {
          id: true,
          status: true,
          tutorRating: true,
          reports: ownReport(currentUserId),
          student: { select: { firstname: true, lastname: true, email: true, whatsapp: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    ...toListing(row, now),
    meetingUrl: row.meetingUrl,
    attendees: row.participants
      .filter(({ status }) => status === "joined")
      .map(({ id, student, tutorRating, reports }) => ({
        participantId: id,
        name: fullName(student),
        email: student.email,
        whatsapp: student.whatsapp,
        ...toFeedback(row, tutorRating, reports, now),
      })),
    leftNames: row.participants
      .filter(({ status }) => status !== "joined")
      .map(({ student }) => fullName(student)),
  }));
};

/**
 * Aquellas en las que está inscrita la persona de la sesión. El contacto del tutor y
 * el enlace solo salen mientras siga inscrita y la sesión no se cancele.
 */
export const getJoinedOpenSessions = async (): Promise<JoinedOpenSession[]> => {
  const currentUserId = await requireUserId();
  const now = new Date();

  const rows = await db.openSession.findMany({
    where: {
      startsAt: { gte: getHomeVisibleSince(now) },
      participants: { some: { studentId: currentUserId, status: "joined" } },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    select: {
      ...listingSelect,
      meetingUrl: true,
      cancelReason: true,
      tutor: {
        select: { ...tutorSelect, email: true, whatsapp: true },
      },
      participants: {
        where: { studentId: currentUserId },
        select: { id: true, studentRating: true, reports: ownReport(currentUserId) },
      },
    },
  });

  return rows.map((row) => {
    const isPublished = row.status === "published";
    const [own] = row.participants;
    return {
      ...toListing(row, now),
      participantId: own.id,
      feedback:
        isPublished && row.startsAt <= now
          ? toFeedback(row, own.studentRating, own.reports, now)
          : null,
      tutorContact: isPublished
        ? { name: fullName(row.tutor), email: row.tutor.email, whatsapp: row.tutor.whatsapp }
        : null,
      meetingUrl: isPublished ? row.meetingUrl : null,
      cancelReason: isPublished ? null : row.cancelReason,
    };
  });
};

/**
 * Evento de calendario, para el tutor o un inscrito. `null` si la sesión no existe,
 * se canceló o no es suya.
 */
export const getOpenSessionCalendarEvent = async (
  id: number
): Promise<OpenSessionCalendarEvent | null> => {
  const currentUserId = await requireUserId();
  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  const row = await db.openSession.findFirst({
    where: {
      id,
      status: "published",
      OR: [
        { tutorId: currentUserId },
        { participants: { some: { studentId: currentUserId, status: "joined" } } },
      ],
    },
    select: {
      id: true,
      tutorId: true,
      startsAt: true,
      duration: true,
      topic: true,
      online: true,
      place: true,
      meetingUrl: true,
      course: { select: { name: true } },
      tutor: { select: { firstname: true, lastname: true } },
    },
  });
  if (!row) {
    return null;
  }

  return {
    uid: openSessionIcsUid(row.id),
    start: row.startsAt,
    durationMinutes: row.duration,
    courseName: row.course.name,
    withName: row.tutorId === currentUserId ? null : fullName(row.tutor),
    topic: row.topic,
    online: row.online,
    place: row.place,
    meetingUrl: row.meetingUrl,
  };
};

export type PublishOptions = {
  /** Materias que da la persona. `isFree`: el servidor la publicará siempre a $0. */
  courses: { id: number; name: string; isFree: boolean }[];
  sessionModality: SessionModality;
};

/** Lo que puede elegir quien publica. Sin materias, todavía no es tutor. */
export const getPublishOptions = async (): Promise<PublishOptions> => {
  const currentUserId = await requireUserId();

  const [user, isMentor] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: currentUserId },
      select: {
        sessionModality: true,
        tutorCourses: {
          select: { course: { select: { id: true, name: true, isLeveling: true } } },
          orderBy: { course: { name: "asc" } },
        },
      },
    }),
    isActiveMentor(currentUserId),
  ]);

  return {
    sessionModality: user.sessionModality,
    courses: user.tutorCourses.map(({ course }) => ({
      id: course.id,
      name: course.name,
      isFree: isMentor && course.isLeveling,
    })),
  };
};

/** ¿Da alguna materia? Solo decide si se muestra «Publicar»; la acción lo comprueba aparte. */
export const canPublishOpenSessions = async (): Promise<boolean> => {
  const currentUserId = await requireUserId();
  return (await db.tutorCourse.count({ where: { tutorId: currentUserId } })) > 0;
};
