/**
 * Ids fijos de la tabla `achievements` que el código otorga o mide
 * directamente. Deben coincidir con las filas ya cargadas en la base; los
 * logros de periodo académico se crean dinámicamente y no van aquí.
 */
export const ACHIEVEMENT_IDS = {
  /** Estudiante de Oro: 30 tutorías completadas como estudiante. */
  STUDENT_GOLD: 2,
  /** Estudiante de Plata: 15 tutorías completadas como estudiante. */
  STUDENT_SILVER: 3,
  /** Estudiante de Bronce: 5 tutorías completadas como estudiante. */
  STUDENT_BRONZE: 4,
  /** Tutor de Oro: 30 tutorías completadas como tutor. */
  TUTOR_GOLD: 5,
  /** Tutor de Plata: 15 tutorías completadas como tutor. */
  TUTOR_SILVER: 6,
  /** Tutor de Bronce: 5 tutorías completadas como tutor. */
  TUTOR_BRONZE: 7,
  /** Se otorga al calificar una tutoría por primera vez. */
  FIRST_RATING: 11,
  /** "Narcisista por Excelencia": intentar solicitarse una tutoría a sí mismo. */
  NARCISSISM: 12,
} as const;
