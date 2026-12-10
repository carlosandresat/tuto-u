/**
 * Modalidad de las tutorías de un tutor (`User.sessionModality`) y sus etiquetas.
 *
 * La base guarda el enum `session_modality` (ONLINE | IN_PERSON | BOTH, por defecto
 * BOTH). Con ONLINE o IN_PERSON el tutor fija la modalidad y el estudiante no puede
 * elegir; con BOTH el estudiante decide al solicitar si la tutoría es online o
 * presencial (`IndividualSession.online`).
 *
 * Archivo puro y sin dependencias: lo importan componentes cliente y la capa de datos.
 * Se usan literales en vez del enum generado por Prisma; el tipo es el mismo.
 */
export const SESSION_MODALITIES = ["ONLINE", "IN_PERSON", "BOTH"] as const;

export type SessionModality = (typeof SESSION_MODALITIES)[number];

/** Valor de la columna para los tutores que nunca la configuraron. */
export const DEFAULT_SESSION_MODALITY: SessionModality = "BOTH";

/** Etiqueta corta: insignia del perfil y opciones del formulario de configuración. */
export const SESSION_MODALITY_LABELS: Record<SessionModality, string> = {
  ONLINE: "Solo online",
  IN_PERSON: "Solo presencial",
  BOTH: "Online y presencial",
};

/** Explicación de cada opción en el formulario de configuración del tutor. */
export const SESSION_MODALITY_DESCRIPTIONS: Record<SessionModality, string> = {
  ONLINE: "Tus tutorías serán siempre por videollamada.",
  IN_PERSON: "Tus tutorías serán siempre en persona.",
  BOTH: "El estudiante elige si la tutoría es online o presencial.",
};

export function isSessionModality(value: unknown): value is SessionModality {
  return (
    typeof value === "string" &&
    (SESSION_MODALITIES as readonly string[]).includes(value)
  );
}

export function allowsOnline(modality: SessionModality): boolean {
  return modality !== "IN_PERSON";
}

export function allowsInPerson(modality: SessionModality): boolean {
  return modality !== "ONLINE";
}

/** ¿Acepta el tutor una tutoría con este valor de `IndividualSession.online`? */
export function allowsSessionMode(modality: SessionModality, online: boolean): boolean {
  return online ? allowsOnline(modality) : allowsInPerson(modality);
}

/**
 * Valor de `online` que la modalidad impone: `true` (ONLINE), `false` (IN_PERSON)
 * o `null` cuando el estudiante puede elegir (BOTH).
 */
export function forcedOnlineValue(modality: SessionModality): boolean | null {
  if (modality === "ONLINE") return true;
  if (modality === "IN_PERSON") return false;
  return null;
}

/**
 * Mensaje de error cuando una solicitud no respeta la modalidad del tutor, o `null`
 * si la modalidad no restringe nada (BOTH).
 */
export function modalityMismatchMessage(modality: SessionModality): string | null {
  if (modality === "ONLINE") return "Este tutor solo ofrece tutorías online";
  if (modality === "IN_PERSON") return "Este tutor solo ofrece tutorías presenciales";
  return null;
}
