import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ClientAvailabilitySchedule } from "@/components/client-time-badges";

describe("Horario público del tutor", () => {
  it("debería unir las horas seguidas en franjas de Ecuador, en 24 h y con el rótulo", () => {
    const html = renderToStaticMarkup(
      createElement(ClientAvailabilitySchedule, {
        availability: [
          { dayOfWeek: 1, timeSlot: 21 }, // lunes 16:00
          { dayOfWeek: 1, timeSlot: 4 }, // domingo 23:00
          { dayOfWeek: 1, timeSlot: 13 }, // lunes 08:00
          { dayOfWeek: 1, timeSlot: 20 }, // lunes 15:00
          { dayOfWeek: 1, timeSlot: 3 }, // domingo 22:00
        ],
      })
    );
    const texts = html.split(/<[^>]*>/).filter(Boolean);

    expect(texts).toEqual([
      "Hora de Ecuador (UTC-5)",
      "Lunes",
      "08:00 – 09:00",
      "15:00 – 17:00",
      "Domingo",
      "22:00 – 24:00",
    ]);
  });
});
