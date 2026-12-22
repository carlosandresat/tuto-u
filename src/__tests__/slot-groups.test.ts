import { describe, it, expect } from "vitest";
import {
  buildSlotDays,
  formatDurationShort,
  formatRating,
  formatTutorCount,
  getDayPeriod,
  getTutorsForSlot,
  groupSlotsByPeriod,
  resolveDuration,
  type TutorOption,
} from "@/lib/slot-groups";

// Viernes 11 de diciembre de 2026, 15:00 en Ecuador.
const NOW = new Date("2026-12-11T20:00:00.000Z");

describe("agrupación de horarios libres", () => {
  it("debería devolver todos los días desde hoy, también los vacíos", () => {
    const days = buildSlotDays(
      [
        // Sábado 12, 10:00 en Ecuador.
        { start: "2026-12-12T15:00:00.000Z" },
        // Sábado 12, 23:00 en Ecuador: ya es domingo en UTC.
        { start: "2026-12-13T04:00:00.000Z" },
      ],
      NOW,
      3
    );

    expect(days.map((d) => [d.key, d.label, d.dayOfMonth, d.slots.length])).toEqual([
      ["2026-12-11", "Hoy", 11, 0],
      ["2026-12-12", "Sáb", 12, 2],
      ["2026-12-13", "Dom", 13, 0],
    ]);
  });

  it("debería repartir las horas en mañana, tarde y noche sin grupos vacíos", () => {
    const groups = groupSlotsByPeriod([
      { start: "2026-12-12T13:00:00.000Z" }, // 08:00
      { start: "2026-12-13T00:00:00.000Z" }, // 19:00
    ]);

    expect(groups.map((g) => [g.period, g.slots.length])).toEqual([
      ["Mañana", 1],
      ["Noche", 1],
    ]);
  });

  it("debería cortar los periodos a las 12:00 y a las 18:00", () => {
    expect(getDayPeriod(11)).toBe("Mañana");
    expect(getDayPeriod(12)).toBe("Tarde");
    expect(getDayPeriod(17)).toBe("Tarde");
    expect(getDayPeriod(18)).toBe("Noche");
  });

  it("debería formatear conteos, calificaciones y duraciones en español", () => {
    expect(formatTutorCount(1)).toBe("1 tutor");
    expect(formatTutorCount(3)).toBe("3 tutores");
    expect(formatRating(4.75)).toBe("4,8");
    expect(formatDurationShort(30)).toBe("30 min");
    expect(formatDurationShort(90)).toBe("1,5 h");
    expect(formatDurationShort(120)).toBe("2 h");
  });
});

describe("duraciones que se ofrecen en el formulario", () => {
  const tutor = (id: string) =>
    ({
      id,
      pricing: [
        { duration: 60, price: "5.00" },
        { duration: 120, price: "9.00" },
      ],
    }) as TutorOption;

  it("debería dejar a cada tutor solo los precios de lo que cabe a esa hora", () => {
    const free = getTutorsForSlot([tutor("a"), tutor("b"), tutor("c")], {
      start: "2026-12-12T15:00:00.000Z",
      tutors: [
        { id: "a", durations: [60] },
        { id: "c", durations: [60, 120] },
      ],
    });

    expect(free.map((t) => [t.id, t.pricing.map((p) => p.duration)])).toEqual([
      ["a", [60]],
      ["c", [60, 120]],
    ]);
  });

  it("debería conservar la duración elegida solo si todavía cabe", () => {
    const options = [{ duration: 60 }, { duration: 90 }];

    expect(resolveDuration(options, "90")).toBe("90");
    expect(resolveDuration(options, "120")).toBe("");
    expect(resolveDuration(options, "")).toBe("");
  });

  it("debería elegir sola la única duración que cabe", () => {
    expect(resolveDuration([{ duration: 60 }], "")).toBe("60");
    expect(resolveDuration([{ duration: 60 }], "120")).toBe("60");
    expect(resolveDuration([], "60")).toBe("");
  });
});
