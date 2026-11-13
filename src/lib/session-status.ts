/**
 * Estados de `IndividualSession.status` y sus etiquetas en español.
 *
 * La base guarda el estado como `TEXT` en inglés y la aplicación solo escribe estos
 * cuatro valores (con UNA sola "l" en "canceled"; ver `src/actions/sessions-data.ts`).
 * Ninguna pantalla debe mostrar el valor crudo: las tarjetas usan la etiqueta en
 * singular y las estadísticas de admin la etiqueta en plural.
 *
 * Archivo puro y sin dependencias: lo importan componentes cliente y la capa de datos.
 */
export const STORED_SESSION_STATUSES = [
  "requested",
  "accepted",
  "rejected",
  "canceled",
] as const;

export type StoredSessionStatus = (typeof STORED_SESSION_STATUSES)[number];

/** Claves de las estadísticas: los estados guardados más los dos derivados. */
export type SessionStatsKey = StoredSessionStatus | "completed" | "other";

/** Etiqueta de la insignia de una sesión (singular). */
export const SESSION_STATUS_LABELS: Record<StoredSessionStatus, string> = {
  requested: "Solicitada",
  accepted: "Aceptada",
  rejected: "Rechazada",
  canceled: "Cancelada",
};

/** Etiquetas de las filas de «Sesiones por estado» en el panel de admin (plural). */
export const SESSION_STATS_LABELS: Record<SessionStatsKey, string> = {
  requested: "Solicitadas",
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
 * Etiqueta en español para la insignia. Un valor desconocido (edición manual, datos
 * antiguos) se muestra tal cual en vez de romper la tarjeta.
 */
export function getSessionStatusLabel(status: string): string {
  return isStoredSessionStatus(status) ? SESSION_STATUS_LABELS[status] : status;
}
