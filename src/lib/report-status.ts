/**
 * Estados de `SessionReport.status`. Archivo puro.
 *
 * - `open`: sin revisar. Mientras tanto, la tutoría no cuenta en los promedios.
 * - `resolved`: revisado y válido. Sigue sin contar.
 * - `dismissed`: infundado. La tutoría vuelve a contar.
 */
export const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Filtro `reports` de una tutoría o de una inscripción: sin reportes, o todos infundados. */
export const WITHOUT_VALID_REPORT = { none: { status: { not: "dismissed" } } } as const;
