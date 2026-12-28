/**
 * Reglas de las tutorías abiertas: un tutor publica una sesión y varios
 * estudiantes se unen, sin aprobación.
 *
 * Archivo puro (solo depende de `booking-rules`, también puro): lo importan los
 * esquemas, los componentes cliente, las acciones y la capa de datos.
 */
import { BOOKING_HORIZON_DAYS, isOfferedStartTime } from "@/lib/booking-rules";

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;

/** La inscripción cierra estas horas antes del inicio. */
export const JOIN_DEADLINE_HOURS = 2;

/** Se publica entre estas horas y estos días antes del inicio; los dos límites se incluyen. */
export const MIN_PUBLISH_HOURS = 12;
export const MAX_PUBLISH_DAYS = BOOKING_HORIZON_DAYS;

export const MIN_CAPACITY = 2;
export const MAX_CAPACITY = 40;

/** Duraciones en minutos, las mismas que un tutor puede ofrecer en su perfil. */
export const OPEN_SESSION_DURATIONS: readonly number[] = [30, 60, 90, 120, 150, 180];

/** Lo máximo que guarda la columna del precio, igual que en las individuales. */
export const MAX_PRICE = 999.99;

/** Caracteres del motivo al cancelar, los mismos que en las individuales. */
export const MAX_CANCEL_REASON = 200;

/** Tutorías abiertas a las que se puede unir una persona en `JOIN_LIMIT_WINDOW_HOURS`. */
export const JOIN_LIMIT = 10;
export const JOIN_LIMIT_WINDOW_HOURS = 24;

/** Horas que una tutoría sigue en el inicio después de empezar, como las individuales. */
const HOME_VISIBLE_HOURS = 60;

/** Solo admite inscripciones una sesión que empieza DESPUÉS de este instante. */
export function getJoinCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() + JOIN_DEADLINE_HOURS * MS_PER_HOUR);
}

/** Desde cuándo cuentan las uniones para el límite. */
export function getJoinLimitWindowStart(now: Date = new Date()): Date {
  return new Date(now.getTime() - JOIN_LIMIT_WINDOW_HOURS * MS_PER_HOUR);
}

/** Inicio más antiguo que todavía se muestra en /home. */
export function getHomeVisibleSince(now: Date = new Date()): Date {
  return new Date(now.getTime() - HOME_VISIBLE_HOURS * MS_PER_HOUR);
}

/** ¿Ya se puede publicar para ese instante, sin que falte demasiado? */
export function isPublishableStart(start: Date, now: Date = new Date()): boolean {
  const ahead = start.getTime() - now.getTime();
  return ahead >= MIN_PUBLISH_HOURS * MS_PER_HOUR && ahead <= MAX_PUBLISH_DAYS * 24 * MS_PER_HOUR;
}

/** Horas de inicio que puede elegir quien publica, de la más próxima a la más lejana. */
export function listPublishableStarts(now: Date = new Date()): Date[] {
  const first =
    Math.ceil((now.getTime() + MIN_PUBLISH_HOURS * MS_PER_HOUR) / MS_PER_HOUR) * MS_PER_HOUR;
  const starts: Date[] = [];
  for (
    let start = new Date(first);
    isPublishableStart(start, now);
    start = new Date(start.getTime() + MS_PER_HOUR)
  ) {
    if (isOfferedStartTime(start)) starts.push(start);
  }
  return starts;
}

/** ¿Ya terminó una sesión de `durationMinutes` que empezó en `start`? */
export function hasEnded(start: Date, durationMinutes: number, now: Date = new Date()): boolean {
  return start.getTime() + durationMinutes * MS_PER_MINUTE <= now.getTime();
}

/** Estado que se muestra. Se calcula al leer: la base solo guarda "published" y "canceled". */
export type OpenSessionState = "open" | "full" | "closed" | "ongoing" | "finished" | "canceled";

export function getOpenSessionState(
  session: {
    status: string;
    startsAt: Date;
    duration: number;
    capacity: number;
    /** Inscritos que no han salido. */
    joinedCount: number;
  },
  now: Date = new Date()
): OpenSessionState {
  if (session.status !== "published") return "canceled";
  if (hasEnded(session.startsAt, session.duration, now)) return "finished";
  if (session.startsAt.getTime() <= now.getTime()) return "ongoing";
  if (session.startsAt.getTime() <= getJoinCutoff(now).getTime()) return "closed";
  return session.joinedCount >= session.capacity ? "full" : "open";
}

export const OPEN_SESSION_STATE_LABELS: Record<OpenSessionState, string> = {
  open: "Abierta",
  full: "Llena",
  closed: "Inscripción cerrada",
  ongoing: "En curso",
  finished: "Terminada",
  canceled: "Cancelada",
};

/** "Queda 1 cupo de 8", "Quedan 5 cupos de 8", "Sin cupos (8 de 8)". */
export function formatSeats(seatsLeft: number, capacity: number): string {
  if (seatsLeft <= 0) return `Sin cupos (${capacity} de ${capacity})`;
  return seatsLeft === 1
    ? `Queda 1 cupo de ${capacity}`
    : `Quedan ${seatsLeft} cupos de ${capacity}`;
}

/** "Gratis" o "$2.50 por persona". */
export function formatPricePerPerson(price: number): string {
  return price === 0 ? "Gratis" : `$${price.toFixed(2)} por persona`;
}

/** ¿Todavía no empieza? Hasta entonces se puede salir o cancelar. */
export function isUpcomingState(state: OpenSessionState): boolean {
  return state === "open" || state === "full" || state === "closed";
}
