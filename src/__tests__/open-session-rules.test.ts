import { describe, expect, it } from "vitest";
import {
  formatPricePerPerson,
  formatSeats,
  getOpenSessionState,
  hasEnded,
  isPublishableStart,
  isUpcomingState,
  listPublishableStarts,
} from "@/lib/open-session-rules";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Lunes 9 de noviembre de 2026, 10:00 en Ecuador.
const NOW = new Date("2026-11-09T15:00:00.000Z");
const inMs = (ms: number) => new Date(NOW.getTime() + ms);

describe("estado calculado de una tutoría abierta", () => {
  const stateAt = (startsIn: number, overrides = {}) =>
    getOpenSessionState(
      {
        status: "published",
        startsAt: inMs(startsIn),
        duration: 60,
        capacity: 5,
        joinedCount: 2,
        ...overrides,
      },
      NOW
    );

  it.each([
    ["abierta con más de 2 h", 2 * HOUR + 1, {}, "open"],
    ["cerrada justo a las 2 h", 2 * HOUR, {}, "closed"],
    ["cerrada aunque también esté llena", HOUR, { joinedCount: 5 }, "closed"],
    ["llena sin cupos", 24 * HOUR, { joinedCount: 5 }, "full"],
    ["en curso desde el inicio", 0, {}, "ongoing"],
    ["en curso hasta el último instante", -HOUR + 1, {}, "ongoing"],
    ["terminada al cumplirse la duración", -HOUR, {}, "finished"],
    ["cancelada antes que nada", -HOUR, { status: "canceled" }, "canceled"],
  ])("debería estar %s", (_caso, startsIn, overrides, state) => {
    expect(stateAt(startsIn, overrides)).toBe(state);
  });

  it("debería dejar salir o cancelar solo antes del inicio", () => {
    expect(isUpcomingState(stateAt(MINUTE))).toBe(true);
    expect(isUpcomingState(stateAt(0))).toBe(false);
    expect(isUpcomingState(stateAt(24 * HOUR, { status: "canceled" }))).toBe(false);
  });

  it("debería terminar según la duración, también al cruzar la medianoche", () => {
    const start = new Date("2026-11-10T04:00:00.000Z"); // 23:00 en Ecuador.
    expect(hasEnded(start, 180, new Date("2026-11-10T06:59:59.999Z"))).toBe(false);
    expect(hasEnded(start, 180, new Date("2026-11-10T07:00:00.000Z"))).toBe(true);
  });
});

describe("cuándo se puede publicar", () => {
  it.each([
    [12 * HOUR - 1, false],
    [12 * HOUR, true],
    [14 * 24 * HOUR, true],
    [14 * 24 * HOUR + 1, false],
  ])("a %i ms del inicio: %s", (ahead, allowed) => {
    expect(isPublishableStart(inMs(ahead), NOW)).toBe(allowed);
  });

  it("debería ofrecer solo horas en punto, de 8:00 a 23:00 de Ecuador, dentro del plazo", () => {
    const starts = listPublishableStarts(NOW).map((start) => start.toISOString());

    // Hoy a las 22:00 y a las 23:00; mañana, desde las 8:00.
    expect(starts.slice(0, 3)).toEqual([
      "2026-11-10T03:00:00.000Z",
      "2026-11-10T04:00:00.000Z",
      "2026-11-10T13:00:00.000Z",
    ]);
    expect(starts.at(-1)).toBe("2026-11-23T15:00:00.000Z");
  });
});

describe("textos", () => {
  it("debería concordar los cupos", () => {
    expect(formatSeats(5, 8)).toBe("Quedan 5 cupos de 8");
    expect(formatSeats(1, 8)).toBe("Queda 1 cupo de 8");
    expect(formatSeats(0, 8)).toBe("Sin cupos (8 de 8)");
  });

  it("debería decir que el precio es por persona", () => {
    expect(formatPricePerPerson(2.5)).toBe("$2.50 por persona");
    expect(formatPricePerPerson(0)).toBe("Gratis");
  });
});
