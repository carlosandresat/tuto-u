/**
 * Reglas de reserva de una tutoría individual.
 *
 * Archivo puro y sin dependencias: lo importan los esquemas (cliente y
 * servidor) y el cálculo de horarios libres.
 */

/** Anticipación mínima para solicitar una tutoría. */
export const MIN_ADVANCE_MS = 8 * 60 * 60 * 1000;

/** Días hacia adelante en los que se ofrecen horarios. */
export const BOOKING_HORIZON_DAYS = 14;

/** Primera y última hora de inicio que se ofrecen, en hora de Ecuador. */
export const FIRST_START_HOUR = 8;
export const LAST_START_HOUR = 23;

/** Días después de una tutoría en los que la app sigue pidiendo calificarla. */
export const RATING_PROMPT_DAYS = 30;
