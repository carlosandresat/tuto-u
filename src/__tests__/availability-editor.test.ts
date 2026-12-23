import { describe, expect, it } from "vitest";
import {
  WEEK_DAYS,
  addRange,
  changeRangeEnd,
  changeRangeStart,
  copyDay,
  createDraft,
  describeDays,
  getEndOptions,
  getShortRangeHint,
  getStartOptions,
  isSameWeek,
  proposeRange,
  removeRange,
  slotsToWeek,
  summarizeWeek,
  toggleDay,
  weekToSlots,
} from "@/lib/availability-editor";
import { AVAILABILITY_HOURS } from "@/lib/booking-rules";
import { TutorAvailabilityEntriesSchema } from "@/schemas";

const [MON, TUE, WED, , , SAT, SUN] = [0, 1, 2, 3, 4, 5, 6];
const FULL_DAY = [...AVAILABILITY_HOURS];

/** Semana con las horas dadas por día (0 = lunes) y el resto vacío. */
const week = (days: Record<number, number[]> = {}) => WEEK_DAYS.map((_, day) => days[day] ?? []);
const draft = (days: Record<number, number[]> = {}) => createDraft(week(days));

describe("Editor de disponibilidad - conversión a UTC", () => {
  it("debería convertir de Ecuador a UTC y de vuelta", () => {
    const slots = [
      { dayOfWeek: 1, timeSlot: 13 }, // lunes 08:00
      { dayOfWeek: 0, timeSlot: 1 }, // sábado 20:00
      { dayOfWeek: 1, timeSlot: 4 }, // domingo 23:00
    ];
    expect(weekToSlots(week({ [MON]: [8], [SAT]: [20], [SUN]: [23] }))).toEqual(slots);
    expect(slotsToWeek(slots)).toEqual(week({ [MON]: [8], [SAT]: [20], [SUN]: [23] }));
  });

  it("debería conservar las 112 horas de la semana, una por una y todas juntas", () => {
    for (let day = 0; day < WEEK_DAYS.length; day++) {
      for (const hour of AVAILABILITY_HOURS) {
        const one = week({ [day]: [hour] });
        const slots = weekToSlots(one);
        expect(slots).toHaveLength(1);
        expect(TutorAvailabilityEntriesSchema.safeParse(slots).success).toBe(true);
        expect(slotsToWeek(slots)).toEqual(one);
      }
    }

    const all = WEEK_DAYS.map(() => FULL_DAY);
    const slots = weekToSlots(all);
    expect(slots).toHaveLength(112);
    expect(TutorAvailabilityEntriesSchema.safeParse(slots).success).toBe(true);
    expect(slotsToWeek(slots.reverse())).toEqual(all);
  });

  it("no debería depender del huso del navegador", () => {
    const tzOriginal = process.env.TZ;
    try {
      process.env.TZ = "Europe/Madrid";
      expect(weekToSlots(week({ 4: [20] }))).toEqual([{ dayOfWeek: 6, timeSlot: 1 }]);
    } finally {
      if (tzOriginal === undefined) delete process.env.TZ;
      else process.env.TZ = tzOriginal;
    }
  });

  it("debería omitir las filas guardadas fuera de las horas que ofrece", () => {
    const loaded = slotsToWeek([
      { dayOfWeek: 1, timeSlot: 12 }, // lunes 07:00
      { dayOfWeek: 1, timeSlot: 13 }, // lunes 08:00
      { dayOfWeek: 1, timeSlot: 5 }, // lunes 00:00
    ]);
    expect(loaded).toEqual(week({ [MON]: [8] }));
    expect(TutorAvailabilityEntriesSchema.safeParse(weekToSlots(loaded)).success).toBe(true);
  });

  it("debería aceptar una semana vacía", () => {
    expect(slotsToWeek([])).toEqual(week());
    expect(weekToSlots(week())).toEqual([]);
    expect(summarizeWeek(week())).toBe("0 h por semana");
  });
});

describe("Editor de disponibilidad - franjas", () => {
  it("debería proponer 2 h después de la última franja, sin tocarla", () => {
    expect(proposeRange([8, 9])).toEqual({ from: 11, to: 13 });
    expect(proposeRange([16, 17, 18, 19])).toEqual({ from: 8, to: 10 });
  });

  it("debería proponer 1 h si no caben 2, y solo rendirse con el día lleno", () => {
    const without = (...free: number[]) => FULL_DAY.filter((hour) => !free.includes(hour));

    expect(proposeRange(without(12, 13, 14))).toEqual({ from: 13, to: 14 });
    expect(proposeRange(without(12))).toEqual({ from: 12, to: 13 });
    expect(proposeRange(FULL_DAY)).toBeNull();
    expect(addRange(draft({ [MON]: FULL_DAY }), MON)).toBeNull();
  });

  it("debería proponer siempre horas libres y dentro del horario", () => {
    for (let mask = 0; mask < 2 ** 16; mask += 7) {
      const hours = AVAILABILITY_HOURS.filter((_, i) => mask & (1 << i));
      const range = proposeRange(hours);
      if (hours.length === 16) continue;
      expect(range).not.toBeNull();
      expect(range!.from).toBeGreaterThanOrEqual(8);
      expect(range!.to).toBeLessThanOrEqual(24);
      expect(hours.some((hour) => range!.from <= hour && hour < range!.to)).toBe(false);
    }
  });

  it("debería avisar al añadir solo si la franja nueva se une a otra", () => {
    expect(addRange(draft({ [MON]: [8, 9] }), MON)).toMatchObject({
      range: { from: 11, to: 13 },
      merged: false,
    });
    expect(addRange(draft({ [MON]: FULL_DAY.slice(0, -1) }), MON)).toMatchObject({
      range: { from: 8, to: 24 },
      merged: true,
    });
  });

  it("debería ofrecer solo inicios y finales que no pisan otra franja", () => {
    const hours = [8, 9, 12, 13, 20];

    expect(getStartOptions(hours, { from: 12, to: 14 })).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(getEndOptions(hours, { from: 12, to: 14 })).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    expect(getStartOptions(hours, { from: 20, to: 21 })).toEqual([14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
    expect(getEndOptions(hours, { from: 20, to: 21 })).toEqual([21, 22, 23, 24]);
  });

  it("no debería perder horas de otras franjas ni dejar un final antes del inicio", () => {
    const start = draft({ [MON]: [8, 9, 12, 13, 20] });
    const range = { from: 12, to: 14 };
    const others = [8, 9, 20];

    for (const from of getStartOptions(start.week[MON], range)) {
      const edit = changeRangeStart(start, MON, range, from);
      expect(edit.draft.week[MON]).toEqual(expect.arrayContaining([...others, from]));
      expect(edit.range.to).toBeGreaterThan(from);
    }
    for (const to of getEndOptions(start.week[MON], range)) {
      const edit = changeRangeEnd(start, MON, range, to);
      expect(edit.draft.week[MON]).toEqual(expect.arrayContaining([...others, to - 1]));
    }
  });

  it("debería mover la franja con su duración si el inicio deja atrás el final", () => {
    const start = draft({ [MON]: [8, 9, 20] });

    expect(changeRangeStart(start, MON, { from: 8, to: 10 }, 9).range).toEqual({ from: 9, to: 10 });
    expect(changeRangeStart(start, MON, { from: 8, to: 10 }, 15).range).toEqual({ from: 15, to: 17 });
    // No cabe entera antes de la siguiente (20:00) ni del final del día.
    expect(changeRangeStart(draft({ [MON]: [8, 9] }), MON, { from: 8, to: 10 }, 23).range).toEqual({
      from: 23,
      to: 24,
    });
  });

  it("debería unir las franjas que se tocan y decirlo", () => {
    const start = draft({ [MON]: [8, 9, 12, 13] });

    const byEnd = changeRangeEnd(start, MON, { from: 8, to: 10 }, 12);
    expect(byEnd).toMatchObject({ range: { from: 8, to: 14 }, merged: true });
    expect(byEnd.draft.week[MON]).toEqual([8, 9, 10, 11, 12, 13]);

    expect(changeRangeStart(start, MON, { from: 12, to: 14 }, 10)).toMatchObject({
      range: { from: 8, to: 14 },
      merged: true,
    });
    expect(changeRangeEnd(start, MON, { from: 8, to: 10 }, 11).merged).toBe(false);
  });

  it("debería quitar solo la franja elegida", () => {
    const start = draft({ [MON]: [8, 9, 12], [TUE]: [8] });
    expect(removeRange(start, MON, { from: 8, to: 10 }).week).toEqual(week({ [MON]: [12], [TUE]: [8] }));
  });
});

describe("Editor de disponibilidad - días", () => {
  it("debería devolver las horas al apagar y encender un día", () => {
    const start = draft({ [MON]: [8, 14, 15] });
    const off = toggleDay(start, MON);
    expect(off.week[MON]).toEqual([]);
    expect(isSameWeek(toggleDay(off, MON).week, start.week)).toBe(true);
  });

  it("debería encender un día sin horas previas de 08:00 a 10:00", () => {
    expect(toggleDay(draft(), TUE).week).toEqual(week({ [TUE]: [8, 9] }));
  });

  it("no debería devolver horas anteriores a un cambio posterior del día", () => {
    const off = toggleDay(draft({ [MON]: [8], [TUE]: [20] }), TUE);
    const copied = copyDay(off, MON, [TUE]);
    const emptied = removeRange(copied, TUE, { from: 8, to: 9 });
    expect(toggleDay(emptied, TUE).week[TUE]).toEqual([8, 9]);
  });

  it("debería reemplazar al copiar y no tocar los demás días ni el original", () => {
    const start = draft({ [MON]: [16, 17], [TUE]: [8], [WED]: [9] });
    const copied = copyDay(start, MON, [TUE, SUN]);

    expect(copied.week).toEqual(week({ [MON]: [16, 17], [TUE]: [16, 17], [WED]: [9], [SUN]: [16, 17] }));
    expect(start.week[TUE]).toEqual([8]);
    // Cambiar la copia no cambia el original.
    expect(removeRange(copied, TUE, { from: 16, to: 18 }).week[MON]).toEqual([16, 17]);
  });
});

describe("Editor de disponibilidad - textos", () => {
  it("debería resumir la semana", () => {
    expect(summarizeWeek(week({ [MON]: [8] }))).toBe("1 h por semana, en 1 día");
    expect(summarizeWeek(week({ [MON]: [8, 9], [WED]: [20] }))).toBe("3 h por semana, en 2 días");
  });

  it("debería nombrar los días copiados", () => {
    expect(describeDays([TUE])).toBe("Mar");
    expect(describeDays([WED, TUE])).toBe("Mar y Mié");
    expect(describeDays([SUN, TUE, WED])).toBe("Mar, Mié y Dom");
  });

  it("debería avisar solo si no cabe la tutoría más corta con precio", () => {
    const oneHour = { from: 19, to: 20 };

    expect(getShortRangeHint(oneHour, [180, 120])).toBe(
      "Los estudiantes no verán esta franja al reservar: tu tutoría más corta dura 2 h."
    );
    expect(getShortRangeHint(oneHour, [90])).toContain("1,5 h");
    expect(getShortRangeHint(oneHour, [120, 60])).toBeNull();
    expect(getShortRangeHint({ from: 19, to: 21 }, [120])).toBeNull();
    expect(getShortRangeHint(oneHour, [])).toBeNull();
  });
});
