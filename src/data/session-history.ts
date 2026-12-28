import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import {
  getRatingWindowStart,
  getResponseCutoff,
  isUnansweredRequest,
} from "@/lib/session-status";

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

export type SessionHistoryItem = {
  sessionId: number;
  /** Papel del usuario en la tutoría. */
  role: HistoryRole;
  result: HistoryResult;
  courseName: string;
  /** La otra persona de la tutoría. */
  withName: string;
  sessionDateTime: Date;
  duration: number;
  price: number;
  online: boolean;
  /** La nota que puso el usuario; `null` si no calificó o si reportó. */
  ownRating: number | null;
  /** El usuario reportó esta tutoría. */
  reported: boolean;
  /** Todavía puede calificarla o reportarla. */
  canRate: boolean;
};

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

/**
 * Tutorías ya cerradas del usuario, como estudiante y como tutor, de la más
 * reciente a la más antigua. No incluye las que están por realizarse ni las
 * solicitudes que aún se pueden responder.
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

  const total = await db.individualSession.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const rows = await db.individualSession.findMany({
    where,
    // El id desempata dos tutorías a la misma hora, para no repetirlas entre páginas.
    orderBy: [{ sessionDateTime: "desc" }, { id: "desc" }],
    skip: (currentPage - 1) * HISTORY_PAGE_SIZE,
    take: HISTORY_PAGE_SIZE,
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
      reports: { where: { reporterId: currentUserId }, select: { id: true }, take: 1 },
    },
  });

  const ratingWindowStart = getRatingWindowStart(now);

  return {
    items: rows.map((row) => {
      const isStudent = row.studentId === currentUserId;
      const other = isStudent ? row.tutor : row.student;
      const storedRating = isStudent ? row.studentRating : row.tutorRating;
      const reported = row.reports.length > 0;
      const itemResult = toHistoryResult(row.status, row.sessionDateTime, now);
      return {
        sessionId: row.id,
        role: isStudent ? "student" : "tutor",
        result: itemResult,
        courseName: row.course.name,
        withName: `${other.firstname} ${other.lastname}`,
        sessionDateTime: row.sessionDateTime,
        duration: row.duration,
        price: Number(row.price),
        online: row.online,
        // Un reporte guarda un 0 que no es una nota.
        ownRating: storedRating === null || reported ? null : Number(storedRating),
        reported,
        canRate:
          itemResult === "completed" &&
          storedRating === null &&
          row.sessionDateTime >= ratingWindowStart,
      };
    }),
    page: currentPage,
    totalPages,
  };
};

/** El `where` ya dejó fuera las sesiones abiertas: aquí solo se nombra el resultado. */
function toHistoryResult(status: string, start: Date, now: Date): HistoryResult {
  if (isUnansweredRequest(status, start, now)) return "unanswered";
  return status === "canceled" || status === "rejected" ? status : "completed";
}
