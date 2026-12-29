import { describe, expect, it } from "vitest";
import { getFeedback } from "@/lib/feedback-rules";

const NOW = new Date("2026-12-20T15:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** [puede calificar, puede reportar] de una tutoría de una hora que empezó hace `ago` ms. */
const options = (ago: number, overrides = {}) => {
  const { canRate, canReport } = getFeedback(
    {
      startsAt: new Date(NOW.getTime() - ago),
      duration: 60,
      ownRating: null,
      reported: false,
      ...overrides,
    },
    NOW
  );
  return [canRate, canReport];
};

describe("calificar y reportar", () => {
  it("debería dejar reportar desde que empieza y calificar desde que termina", () => {
    expect(options(-1)).toEqual([false, false]);
    expect(options(0)).toEqual([false, true]);
    expect(options(60 * MINUTE - 1)).toEqual([false, true]);
    expect(options(60 * MINUTE)).toEqual([true, true]);
  });

  it("debería cerrar los dos plazos a los 30 días del inicio", () => {
    expect(options(30 * DAY)).toEqual([true, true]);
    expect(options(30 * DAY + 1)).toEqual([false, false]);
  });

  it("debería dejar reportar a quien ya calificó, pero no calificar otra vez", () => {
    // Un 0 también es una nota.
    for (const ownRating of [0, 4.5]) {
      expect(options(DAY, { ownRating })).toEqual([false, true]);
    }
  });

  it("no debería dejar calificar ni repetir el reporte a quien ya reportó", () => {
    expect(options(DAY, { reported: true })).toEqual([false, false]);
  });
});
