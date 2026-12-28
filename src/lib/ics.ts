/**
 * Archivo de calendario (.ics, RFC 5545) de una tutoría aceptada o de una abierta.
 *
 * Archivo puro: lo usan los correos (adjunto) y las rutas de
 * descarga de las tarjetas. Las horas van en UTC (sufijo Z), así que cada
 * calendario las muestra en el huso de quien lo abre sin que haya que
 * declarar zonas horarias.
 */

const APP_URL = "https://tutou.app/home";
const MS_PER_MINUTE = 60 * 1000;

type CalendarEventDetails = {
  start: Date;
  durationMinutes: number;
  courseName: string;
  topic: string;
  online: boolean;
  place: string | null;
  meetingUrl: string | null;
};

export type SessionCalendarEvent = CalendarEventDetails & {
  sessionId: number;
  /** Nombre de la otra persona: el tutor para el estudiante y viceversa. */
  withName: string;
};

export type OpenSessionCalendarEvent = CalendarEventDetails & {
  /** Ver `openSessionIcsUid`: los ids de las abiertas y las individuales se repiten. */
  uid: string;
  /** Nombre del tutor, o `null` en el evento del propio tutor. */
  withName: string | null;
};

/** 20261217T210000Z */
function formatIcsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escapa un valor TEXT: barra invertida, punto y coma, coma y saltos de línea. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/**
 * Corta una línea en trozos de 75 octetos como máximo (los de continuación
 * empiezan con un espacio). Cuenta bytes UTF-8 para no partir una tilde.
 */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (currentBytes + charBytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
    }
    current += char;
    currentBytes += charBytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Identificador del evento de una tutoría abierta. */
export function openSessionIcsUid(openSessionId: number): string {
  return `open-session-${openSessionId}@tutou.app`;
}

export function buildSessionIcs(
  event: SessionCalendarEvent | OpenSessionCalendarEvent,
  now: Date = new Date()
): string {
  const uid = "uid" in event ? event.uid : `session-${event.sessionId}@tutou.app`;
  const end = new Date(event.start.getTime() + event.durationMinutes * MS_PER_MINUTE);
  const location = event.online ? event.meetingUrl ?? "Online" : event.place ?? "";
  const description = [
    `Tema: ${event.topic}`,
    event.online && event.meetingUrl ? `Videollamada: ${event.meetingUrl}` : null,
    `Ver en Tuto-U: ${APP_URL}`,
  ]
    .filter(Boolean)
    .join("\n");
  const summary =
    event.withName === null
      ? `Tutoría abierta de ${event.courseName}`
      : `Tutoría de ${event.courseName} con ${event.withName}`;

  const alarm = (trigger: string) => [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(summary)}`,
    `TRIGGER:${trigger}`,
    "END:VALARM",
  ];

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tuto-U//Tutorias//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatIcsDate(now)}`,
    `DTSTART:${formatIcsDate(event.start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
    ...(event.online && event.meetingUrl ? [`URL:${event.meetingUrl}`] : []),
    // Los mismos avisos que se pensaron para los recordatorios: 24 h y 2 h antes.
    ...alarm("-P1D"),
    ...alarm("-PT2H"),
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/** Nombre del archivo adjunto o descargado. */
export function sessionIcsFilename(sessionId: number): string {
  return `tutoria-${sessionId}.ics`;
}

export function openSessionIcsFilename(openSessionId: number): string {
  return `tutoria-abierta-${openSessionId}.ics`;
}
