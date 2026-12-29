import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getFeedback, type AttendeeFeedback, type Feedback } from "@/lib/feedback-rules";
import { getResponseCutoff, isUnansweredRequest } from "@/lib/session-status";

/** Tutorías por página. */
export const HISTORY_PAGE_SIZE = 10;

export const HISTORY_ROLES = ["student", "tutor"] as const;
export type HistoryRole = (typeof HISTORY_ROLES)[number];

/** Cómo terminó una tutoría. "completed" y "unanswered" se calculan al leer. */
export const HISTORY_RESULTS = ["completed", "canceled", "rejected", "unanswered"] as const;
export type HistoryResult = (typeof HISTORY_RESULTS)[number];

/** Filtros de la página; `null` es "todas". */
export type HistoryFilters = {
  role: HistoryRole | null;
  result: HistoryResult | null;
  page: number;
};

type HistoryItemBase = {
  courseName: string;
  sessionDateTime: Date;
  duration: number;
  /** En una abierta, por persona. */
  price: number;
  online: boolean;
};

export type IndividualHistoryItem = HistoryItemBase & {
  kind: "individual";
  sessionId: number;
  /** Papel del usuario en la tutoría. */
  role: HistoryRole;
  result: HistoryResult;
  /** La otra persona de la tutoría. */
  withName: string;
  /** `null` si la tutoría no se realizó. */
  feedback: Feedback | null;
};

/** "empty": la publicó y llegó la hora sin ningún inscrito. No es una tutoría dada. */
export type OpenHistoryResult = "completed" | "canceled" | "empty";

export type OpenHistoryItem = HistoryItemBase & {
  kind: "open";
  openSessionId: number;
  result: OpenHistoryResult;
} & (
    | { role: "student"; withName: string; participantId: number; feedback: Feedback | null }
    /** Los inscritos, solo por su nombre. Quien salió no está. */
    | { role: "tutor"; attendees: AttendeeFeedback[] }
  );

export type SessionHistoryItem = IndividualHistoryItem | OpenHistoryItem;

export type SessionHistoryPage = {
  items: SessionHistoryItem[];
  page: number;
  totalPages: number;
};

const parseOption = <T extends string>(options: readonly T[], value: unknown): T | null =>
  options.find((option) => option === value) ?? null;

/** Filtros a partir de la URL. Un valor desconocido equivale a no filtrar. */
export function parseHistoryFilters(
  params: Record<string, string | string[] | undefined>
): HistoryFilters {
  const page = Number(params.page);
  return {
    role: parseOption(HISTORY_ROLES, params.role),
    result: parseOption(HISTORY_RESULTS, params.result),
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

const resultWhere = (
  now: Date
): Record<HistoryResult, Prisma.IndividualSessionWhereInput> => ({
  completed: { status: "accepted", sessionDateTime: { lt: now } },
  canceled: { status: "canceled" },
  rejected: { status: "rejected" },
  unanswered: { status: "requested", sessionDateTime: { lte: getResponseCutoff(now) } },
});

const JOINED = { status: "joined" } as const;

/**
 * Abiertas del usuario con ese resultado; `null` si ninguna puede tenerlo. Una abierta
 * no se rechaza ni queda sin respuesta, y sin inscritos solo sale al ver todas.
 */
const openSessionWhere = (
  userId: string,
  role: HistoryRole | null,
  result: HistoryResult | null,
  now: Date
): Prisma.OpenSessionWhereInput | null => {
  if (result === "rejected" || result === "unanswered") return null;

  const asStudent = { participants: { some: { studentId: userId, ...JOINED } } };
  const asTutor = { tutorId: userId };
  const started = { status: "published", startsAt: { lt: now } };
  return {
    AND: [
      role === "student" ? asStudent : role === "tutor" ? asTutor : { OR: [asStudent, asTutor] },
      result === "canceled"
        ? { status: "canceled" }
        : result === "completed"
          ? { ...started, participants: { some: JOINED } }
          : { OR: [started, { status: "canceled" }] },
    ],
  };
};

const toRating = (rating: Prisma.Decimal | null) => (rating === null ? null : Number(rating));

const fullName = (person: { firstname: string | null; lastname: string | null }) =>
  `${person.firstname} ${person.lastname}`;

/** Individuales del usuario, de la más reciente a la más antigua. */
const findIndividual = async (
  where: Prisma.IndividualSessionWhereInput,
  take: number,
  userId: string,
  now: Date
): Promise<IndividualHistoryItem[]> => {
  const rows = await db.individualSession.findMany({
    where,
    // El id desempata dos tutorías a la misma hora, para no repetirlas entre páginas.
    orderBy: [{ sessionDateTime: "desc" }, { id: "desc" }],
    take,
    select: {
      id: true,
      studentId: true,
      status: true,
      sessionDateTime: true,
      duration: true,
      price: true,
      online: true,
      studentRating: true,
      tutorRating: true,
      course: { select: { name: true } },
      student: { select: { firstname: true, lastname: true } },
      tutor: { select: { firstname: true, lastname: true } },
      reports: { where: { reporterId: userId }, select: { id: true }, take: 1 },
    },
  });

  return rows.map((row) => {
    const isStudent = row.studentId === userId;
    const result = toHistoryResult(row.status, row.sessionDateTime, now);
    const storedRating = toRating(isStudent ? row.studentRating : row.tutorRating);
    const reported = row.reports.length > 0;
    return {
      kind: "individual",
      sessionId: row.id,
      role: isStudent ? "student" : "tutor",
      result,
      courseName: row.course.name,
      withName: fullName(isStudent ? row.tutor : row.student),
      sessionDateTime: row.sessionDateTime,
      duration: row.duration,
      price: Number(row.price),
      online: row.online,
      feedback:
        result === "completed"
          ? getFeedback(
              {
                startsAt: row.sessionDateTime,
                duration: row.duration,
                // Un reporte sin nota previa guarda un 0 que no es una nota.
                ownRating: reported && storedRating === 0 ? null : storedRating,
                reported,
              },
              now
            )
          : null,
    };
  });
};

/** Abiertas del usuario, en el mismo orden que las individuales. */
const findOpen = async (
  where: Prisma.OpenSessionWhereInput,
  take: number,
  userId: string,
  now: Date
): Promise<OpenHistoryItem[]> => {
  const rows = await db.openSession.findMany({
    where,
    orderBy: [{ startsAt: "desc" }, { id: "desc" }],
    take,
    select: {
      id: true,
      tutorId: true,
      status: true,
      startsAt: true,
      duration: true,
      price: true,
      online: true,
      course: { select: { name: true } },
      tutor: { select: { firstname: true, lastname: true } },
      participants: {
        // Un inscrito solo recibe su propia fila: no ve quiénes son los demás.
        where: { ...JOINED, OR: [{ studentId: userId }, { openSession: { tutorId: userId } }] },
        orderBy: { joinedAt: "asc" },
        select: {
          id: true,
          studentRating: true,
          tutorRating: true,
          student: { select: { firstname: true, lastname: true } },
          reports: { where: { reporterId: userId }, select: { id: true }, take: 1 },
        },
      },
    },
  });

  return rows.map((row) => {
    const { startsAt, duration, participants } = row;
    const isCanceled = row.status === "canceled";
    const base = {
      kind: "open" as const,
      openSessionId: row.id,
      courseName: row.course.name,
      sessionDateTime: startsAt,
      duration,
      price: Number(row.price),
      online: row.online,
    };
    const toFeedback = (rating: Prisma.Decimal | null, reports: unknown[]) =>
      getFeedback(
        { startsAt, duration, ownRating: toRating(rating), reported: reports.length > 0 },
        now
      );

    if (row.tutorId === userId) {
      return {
        ...base,
        role: "tutor",
        result: isCanceled ? "canceled" : participants.length === 0 ? "empty" : "completed",
        attendees: participants.map(({ id, student, tutorRating, reports }) => ({
          participantId: id,
          name: fullName(student),
          ...toFeedback(tutorRating, reports),
        })),
      };
    }
    const [own] = participants;
    return {
      ...base,
      role: "student",
      result: isCanceled ? "canceled" : "completed",
      withName: fullName(row.tutor),
      participantId: own.id,
      feedback: isCanceled ? null : toFeedback(own.studentRating, own.reports),
    };
  });
};

const itemId = (item: SessionHistoryItem) =>
  item.kind === "open" ? item.openSessionId : item.sessionId;

/** De la más reciente a la más antigua. Los empates tienen un orden fijo, el de cada consulta. */
const byDateDesc = (a: SessionHistoryItem, b: SessionHistoryItem) =>
  b.sessionDateTime.getTime() - a.sessionDateTime.getTime() ||
  a.kind.localeCompare(b.kind) ||
  itemId(b) - itemId(a);

/**
 * Tutorías ya cerradas del usuario, individuales y abiertas, como estudiante y como
 * tutor, de la más reciente a la más antigua. No incluye las que están por realizarse,
 * las solicitudes que aún se pueden responder ni las abiertas de las que salió.
 *
 * Nunca devuelve el contacto de la otra persona, el enlace de la videollamada
 * ni la calificación o el comentario que dejó: los comentarios son privados.
 */
export const getSessionHistory = async ({
  role,
  result,
  page,
}: HistoryFilters): Promise<SessionHistoryPage> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const currentUserId = session.user.id;
  const now = new Date();

  const asStudent = { studentId: currentUserId };
  const asTutor = { tutorId: currentUserId };
  const byResult = resultWhere(now);
  const where: Prisma.IndividualSessionWhereInput = {
    AND: [
      role === "student" ? asStudent : role === "tutor" ? asTutor : { OR: [asStudent, asTutor] },
      result ? byResult[result] : { OR: HISTORY_RESULTS.map((key) => byResult[key]) },
    ],
  };

  const openWhere = openSessionWhere(currentUserId, role, result, now);

  const [individualCount, openCount] = await Promise.all([
    db.individualSession.count({ where }),
    openWhere ? db.openSession.count({ where: openWhere }) : 0,
  ]);
  const totalPages = Math.max(1, Math.ceil((individualCount + openCount) / HISTORY_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  // Hasta el final de esta página, las tutorías mezcladas salen de las primeras `end`
  // de cada consulta: con menos podría faltar alguna.
  const end = currentPage * HISTORY_PAGE_SIZE;
  const [individual, open] = await Promise.all([
    findIndividual(where, end, currentUserId, now),
    openWhere ? findOpen(openWhere, end, currentUserId, now) : [],
  ]);

  return {
    items: [...individual, ...open].sort(byDateDesc).slice(end - HISTORY_PAGE_SIZE, end),
    page: currentPage,
    totalPages,
  };
};

/** El `where` ya dejó fuera las que siguen pendientes: aquí solo se nombra el resultado. */
function toHistoryResult(status: string, start: Date, now: Date): HistoryResult {
  if (isUnansweredRequest(status, start, now)) return "unanswered";
  return status === "canceled" || status === "rejected" ? status : "completed";
}
