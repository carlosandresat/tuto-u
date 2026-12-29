import { describe, it, expect } from "vitest";
import {
  buildSessionIcs,
  escapeIcsText,
  foldIcsLine,
  openSessionIcsFilename,
  openSessionIcsUid,
  sessionIcsFilename,
  type SessionCalendarEvent,
} from "@/lib/ics";

// Jueves 17 de diciembre de 2026, 16:00 en Ecuador = 21:00 UTC.
const base: SessionCalendarEvent = {
  sessionId: 42,
  start: new Date("2026-12-17T21:00:00.000Z"),
  durationMinutes: 90,
  courseName: "Cálculo 1",
  withName: "Ana Pérez",
  topic: "Integrales; por partes, y más",
  online: false,
  place: "Biblioteca, sala 3",
  meetingUrl: null,
};
const NOW = new Date("2026-12-11T15:30:00.000Z");

const unfold = (ics: string) => ics.replace(/\r\n /g, "");

describe("archivo de calendario", () => {
  it("debería usar CRLF y horas UTC con la duración de la sesión", () => {
    const ics = buildSessionIcs(base, NOW);

    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20261217T210000Z");
    expect(ics).toContain("DTEND:20261217T223000Z");
    expect(ics).toContain("DTSTAMP:20261211T153000Z");
    expect(ics).toContain("UID:session-42@tutou.app");
  });

  it("debería escapar el texto y poner el lugar de una sesión presencial", () => {
    const ics = unfold(buildSessionIcs(base, NOW));

    expect(ics).toContain("SUMMARY:Tutoría de Cálculo 1 con Ana Pérez");
    expect(ics).toContain("LOCATION:Biblioteca\\, sala 3");
    expect(ics).toContain("DESCRIPTION:Tema: Integrales\\; por partes\\, y más\\nVer en Tuto-U");
    expect(ics).not.toContain("URL:");
  });

  it("debería usar el enlace de la videollamada en una sesión online", () => {
    const ics = unfold(
      buildSessionIcs(
        { ...base, online: true, place: "Virtual", meetingUrl: "https://meet.google.com/abc-defg-hij" },
        NOW
      )
    );

    expect(ics).toContain("LOCATION:https://meet.google.com/abc-defg-hij");
    expect(ics).toContain("URL:https://meet.google.com/abc-defg-hij");
    expect(ics).toContain("Videollamada: https://meet.google.com/abc-defg-hij");
  });

  it("debería avisar 24 h y 2 h antes", () => {
    const ics = buildSessionIcs(base, NOW);

    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("TRIGGER:-PT2H");
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(2);
  });

  it("no debería dejar líneas de más de 75 octetos", () => {
    const ics = buildSessionIcs({ ...base, topic: "á".repeat(120) }, NOW);
    const encoder = new TextEncoder();

    for (const line of ics.split("\r\n")) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("no debería partir un carácter de varios bytes al plegar", () => {
    const folded = foldIcsLine(`DESCRIPTION:${"é".repeat(60)}`);

    expect(folded.replace(/\r\n /g, "")).toBe(`DESCRIPTION:${"é".repeat(60)}`);
  });

  it("debería escapar barras invertidas y saltos de línea", () => {
    expect(escapeIcsText("a\\b\nc")).toBe("a\\\\b\\nc");
  });

  it("debería nombrar el archivo con el id de la sesión", () => {
    expect(sessionIcsFilename(42)).toBe("tutoria-42.ics");
  });

  it("no debería confundir una tutoría abierta con la individual del mismo id", () => {
    const { sessionId, ...details } = base;
    const ics = buildSessionIcs({ ...details, uid: openSessionIcsUid(sessionId) }, NOW);

    expect(ics).toContain("UID:open-session-42@tutou.app\r\n");
    expect(ics).not.toContain("UID:session-42@");
    expect(openSessionIcsFilename(42)).not.toBe(sessionIcsFilename(42));
  });

  it("debería nombrar solo la materia en el evento del tutor de una abierta", () => {
    const { sessionId, ...details } = base;
    const ics = unfold(
      buildSessionIcs({ ...details, withName: null, uid: openSessionIcsUid(sessionId) }, NOW)
    );

    expect(ics).toContain("SUMMARY:Tutoría abierta de Cálculo 1\r\n");
    expect(ics).not.toContain("null");
  });
});
