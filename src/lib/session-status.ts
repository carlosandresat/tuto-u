/**
 * Estados de `IndividualSession.status` y sus etiquetas en español.
 *
 * La base guarda el estado como `TEXT` en inglés y la aplicación solo escribe estos
 * cuatro valores (con UNA sola "l" en "canceled"; ver `src/actions/sessions-data.ts`).
 * Ninguna pantalla debe mostrar el valor crudo: las tarjetas usan la etiqueta en
 * singular y las estadísticas de admin la etiqueta en plural.
 *
 * Aquí viven también los plazos que dependen de la fecha de la sesión: hasta cuándo
 * responde el tutor, y desde y hasta cuándo se califica o reporta. Se calculan al
 * leer; no se guardan ni hay una tarea programada.
 *
 * Archivo puro: lo importan componentes cliente, las acciones y la capa de datos.
 */
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

export const STORED_SESSION_STATUSES = [
  "requested",
  "accepted",
  "rejected",
  "canceled",
] as const;

export type StoredSessionStatus = (typeof STORED_SESSION_STATUSES)[number];

/** El tutor puede responder hasta estas horas antes del inicio. */
export const RESPONSE_DEADLINE_HOURS = 1;

/** "1 hora", para los textos que explican el plazo. */
export const RESPONSE_DEADLINE_LABEL = `${RESPONSE_DEADLINE_HOURS} hora`;

/**
 * Una solicitud admite respuesta solo si empieza DESPUÉS de este instante. Lo usa
 * tal cual el `where` de aceptar y rechazar: justo a 1 h ya no se puede responder.
 */
export function getResponseCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() + RESPONSE_DEADLINE_HOURS * MS_PER_HOUR);
}

/** ¿Es una solicitud que el tutor ya no puede responder? */
export function isUnansweredRequest(
  status: string,
  sessionDateTime: Date,
  now: Date = new Date()
): boolean {
  return status === "requested" && sessionDateTime.getTime() <= getResponseCutoff(now).getTime();
}

/** Estado que se muestra: el guardado, salvo una solicitud que se quedó sin respuesta. */
export function getDisplayStatus(
  status: string,
  sessionDateTime: Date,
  now: Date = new Date()
): string {
  return isUnansweredRequest(status, sessionDateTime, now) ? "unanswered" : status;
}

/**
 * Inicio más antiguo que todavía se puede calificar o reportar; ese instante se
 * incluye. Lo comparten el aviso del inicio, el historial y las acciones.
 */
export function getRatingWindowStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - RATING_PROMPT_DAYS * 24 * MS_PER_HOUR);
}

/**
 * Inicio más reciente con el que una tutoría de esta duración ya terminó; ese
 * instante se incluye. Se califica desde que termina y se reporta desde que empieza.
 */
export function getEndedCutoff(durationMinutes: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - durationMinutes * MS_PER_MINUTE);
}

/** ¿Ya pasó la hora de fin de la tutoría? */
export function hasSessionEnded(
  sessionDateTime: Date,
  durationMinutes: number,
  now: Date = new Date()
): boolean {
  return sessionDateTime.getTime() <= getEndedCutoff(durationMinutes, now).getTime();
}

/** Claves de las estadísticas: los estados guardados más los tres derivados. */
export type SessionStatsKey = StoredSessionStatus | "unanswered" | "completed" | "other";

/** Etiqueta de la insignia de una sesión (singular), con el estado derivado «Sin respuesta». */
export const SESSION_STATUS_LABELS: Record<StoredSessionStatus | "unanswered", string> = {
  requested: "Solicitada",
  unanswered: "Sin respuesta",
  accepted: "Aceptada",
  rejected: "Rechazada",
  canceled: "Cancelada",
};

/** Etiquetas de las filas de «Sesiones por estado» en el panel de admin (plural). */
export const SESSION_STATS_LABELS: Record<SessionStatsKey, string> = {
  requested: "Solicitadas (por responder)",
  unanswered: "Sin respuesta",
  accepted: "Aceptadas (por realizarse)",
  completed: "Completadas",
  rejected: "Rechazadas",
  canceled: "Canceladas",
  other: "Otras",
};

export function isStoredSessionStatus(status: string): status is StoredSessionStatus {
  return (STORED_SESSION_STATUSES as readonly string[]).includes(status);
}

/**
 * Etiqueta en español para la insignia; acepta lo que devuelve `getDisplayStatus`. Un
 * valor desconocido (edición manual, datos antiguos) se muestra tal cual en vez de romper la tarjeta.
 */
export function getSessionStatusLabel(status: string): string {
  return isStoredSessionStatus(status) || status === "unanswered"
    ? SESSION_STATUS_LABELS[status]
    : status;
}
