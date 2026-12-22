import { describe, it, expect } from "vitest";
import {
  APP_TIME_ZONE,
  formatAppDateTime,
  formatAppDate,
  utcSlotToAppSlot,
  appSlotToUtcSlot,
  appDateTimeToUtc,
  getAppDayOfWeek,
  getAppHour,
  getAppDateKey,
  formatAppClock,
  formatAppHour,
  formatAppWeekdayDate,
} from "@/lib/app-time";

// Normaliza espacios NBSP/narrow que algunas versiones de ICU insertan entre
// hora y minutos, y el conector " a las " de ICU 74+ (Node 22+) en lugar de ", ",
// para que la comparación no dependa de la versión de Node.
const norm = (value: string) =>
  value.replace(/[  ]/g, " ").replace(" a las ", ", ");

describe("lib/app-time", () => {
  it("debería fijar el huso horario del producto en America/Guayaquil", () => {
    expect(APP_TIME_ZONE).toBe("America/Guayaquil");
  });

  describe("formatAppDateTime", () => {
    it("debería formatear una sesión nocturna en el día y hora de Ecuador, no del servidor", () => {
      // 2026-08-22T02:00:00Z son las 21:00 del 21 de agosto en Ecuador (UTC-5).
      // Sin fijar el huso, un servidor en UTC (Vercel) mostraría "22 de agosto...02:00":
      // día Y hora equivocados. Esta es la aserción que prueba el bug de F1.
      const result = formatAppDateTime(new Date("2026-08-22T02:00:00Z"));
      expect(norm(result)).toBe("21 de agosto de 2026, 21:00");
    });

    it("debería aceptar un string ISO igual que un Date", () => {
      const result = formatAppDateTime("2026-08-22T02:00:00Z");
      expect(norm(result)).toBe("21 de agosto de 2026, 21:00");
    });
  });

  it.each([
    [0, "00:00"],
    [8, "08:00"],
    [12, "12:00"],
    [15, "15:00"],
    [22, "22:00"],
  ])("debería escribir la hora %i como %s, en formato de 24 h", (hour, label) => {
    expect(formatAppHour(hour)).toBe(label);
  });

  describe("formatAppDate", () => {
    it("debería formatear la fecha corta de un logro en el huso de Ecuador", () => {
      const result = formatAppDate(new Date("2026-08-22T02:00:00Z"));
      expect(norm(result)).toBe("21 ago 2026");
    });
  });

  describe("utcSlotToAppSlot / appSlotToUtcSlot", () => {
    it("debería convertir lunes 03:00 UTC en domingo 22:00 de Ecuador", () => {
      expect(utcSlotToAppSlot({ dayOfWeek: 1, timeSlot: 3 })).toEqual({ dayOfWeek: 0, timeSlot: 22 });
      expect(appSlotToUtcSlot({ dayOfWeek: 0, timeSlot: 22 })).toEqual({ dayOfWeek: 1, timeSlot: 3 });
    });

    it("debería dar la vuelta a la semana del domingo al sábado", () => {
      expect(utcSlotToAppSlot({ dayOfWeek: 0, timeSlot: 2 })).toEqual({ dayOfWeek: 6, timeSlot: 21 });
      expect(appSlotToUtcSlot({ dayOfWeek: 6, timeSlot: 21 })).toEqual({ dayOfWeek: 0, timeSlot: 2 });
    });

    it("debería conservar los 56 bloques del formulario al ir y volver", () => {
      for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
        for (let timeSlot = 8; timeSlot <= 22; timeSlot += 2) {
          const app = { dayOfWeek, timeSlot };
          expect(utcSlotToAppSlot(appSlotToUtcSlot(app))).toEqual(app);
        }
      }
    });
  });

  describe("appDateTimeToUtc", () => {
    it("debería usar el día del calendario y la hora de Ecuador, sin importar el huso local", () => {
      // new Date(2026, 10, 8) = medianoche local del 8 de noviembre (domingo).
      const utc = appDateTimeToUtc(new Date(2026, 10, 8), 22);
      expect(utc.toISOString()).toBe("2026-11-09T03:00:00.000Z");
    });

    it("debería respetar los minutos", () => {
      const utc = appDateTimeToUtc(new Date(2026, 10, 8), 9, 30);
      expect(utc.toISOString()).toBe("2026-11-08T14:30:00.000Z");
    });
  });

  describe("getAppDayOfWeek / getAppHour", () => {
    it("debería devolver el día y la hora de Ecuador de un instante UTC", () => {
      const instant = new Date("2026-11-09T03:00:00Z"); // domingo 22:00 en Ecuador
      expect(getAppDayOfWeek(instant)).toBe(0);
      expect(getAppHour(instant)).toBe(22);
    });
  });

  describe("getAppDateKey / formatAppClock / formatAppWeekdayDate", () => {
    // Jueves 17 de diciembre de 2026, 22:00 en Ecuador = viernes 03:00 UTC.
    const instant = "2026-12-18T03:00:00.000Z";

    it("debería usar el día de Ecuador, no el de UTC", () => {
      expect(getAppDateKey(instant)).toBe("2026-12-17");
    });

    it("debería formatear la hora en 24 h", () => {
      expect(formatAppClock(instant)).toBe("22:00");
    });

    it("debería nombrar el día de la semana y la fecha en Ecuador", () => {
      expect(formatAppWeekdayDate(instant)).toBe("jueves 17 de diciembre");
    });
  });
});
