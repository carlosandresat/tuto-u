import { describe, expect, it } from "vitest";
import { formatHourRange, getWeeklyRanges, hoursToRanges, rangeToHours } from "@/lib/hour-ranges";

describe("Franjas de horas", () => {
  it.each([
    ["ninguna hora", [], []],
    ["una hora suelta", [9], [{ from: 9, to: 10 }]],
    ["horas seguidas", [16, 17, 18], [{ from: 16, to: 19 }]],
    ["horas con un hueco", [8, 9, 11], [{ from: 8, to: 10 }, { from: 11, to: 12 }]],
    ["horas desordenadas y repetidas", [17, 8, 16, 17], [{ from: 8, to: 9 }, { from: 16, to: 18 }]],
    ["el final del día", [22, 23], [{ from: 22, to: 24 }]],
  ])("debería unir %s", (_caso, hours, ranges) => {
    expect(hoursToRanges(hours)).toEqual(ranges);
  });

  it("debería volver a las mismas horas", () => {
    expect(hoursToRanges([8, 9, 14, 23]).flatMap(rangeToHours)).toEqual([8, 9, 14, 23]);
  });

  it("debería escribir el final del día como 24:00", () => {
    expect(formatHourRange({ from: 8, to: 10 })).toBe("08:00 – 10:00");
    expect(formatHourRange({ from: 22, to: 24 })).toBe("22:00 – 24:00");
  });

  it("debería agrupar por día de Ecuador, de lunes a domingo, y cruzar la medianoche UTC", () => {
    expect(
      getWeeklyRanges([
        { dayOfWeek: 0, timeSlot: 0 }, // sábado 19:00
        { dayOfWeek: 0, timeSlot: 13 }, // domingo 08:00
        { dayOfWeek: 6, timeSlot: 23 }, // sábado 18:00
        { dayOfWeek: 1, timeSlot: 13 }, // lunes 08:00
      ])
    ).toEqual([
      { dayOfWeek: 1, ranges: [{ from: 8, to: 9 }] },
      { dayOfWeek: 6, ranges: [{ from: 18, to: 20 }] },
      { dayOfWeek: 0, ranges: [{ from: 8, to: 9 }] },
    ]);
  });
});
