/**
 * Quién puede calificar o reportar una tutoría, y desde cuándo. Archivo puro: lo
 * usan la capa de datos y las pantallas para decidir qué botones mostrar.
 */
import { hasEnded } from "@/lib/open-session-rules";
import { getRatingWindowStart } from "@/lib/session-status";

/** Lo que una persona ya opinó de una tutoría y lo que todavía puede hacer. */
export type Feedback = {
  /** La nota que puso; `null` si no calificó. */
  ownRating: number | null;
  reported: boolean;
  canRate: boolean;
  canReport: boolean;
};

/** Un inscrito, visto por el tutor. */
export type AttendeeFeedback = Feedback & { participantId: number; name: string };

/**
 * Se reporta desde que la tutoría empieza, aunque ya se haya calificado; se califica
 * desde que termina. Los dos plazos acaban a la vez, y quien reportó ya no califica.
 */
export function getFeedback(
  tutoring: {
    startsAt: Date;
    /** Minutos. */
    duration: number;
    ownRating: number | null;
    reported: boolean;
  },
  now: Date = new Date()
): Feedback {
  const { startsAt, duration, ownRating, reported } = tutoring;
  const canReport = !reported && startsAt <= now && startsAt >= getRatingWindowStart(now);
  return {
    ownRating,
    reported,
    canReport,
    canRate: canReport && ownRating === null && hasEnded(startsAt, duration, now),
  };
}
