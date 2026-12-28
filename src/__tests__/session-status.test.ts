import { describe, expect, it } from "vitest";
import {
  getDisplayStatus,
  getRatingWindowStart,
  getResponseCutoff,
  isUnansweredRequest,
  SESSION_STATS_LABELS,
  STORED_SESSION_STATUSES,
  getSessionStatusLabel,
  isStoredSessionStatus,
} from "@/lib/session-status";

describe("lib/session-status", () => {
  it("debería mostrar en español cada estado guardado", () => {
    expect(getSessionStatusLabel("requested")).toBe("Solicitada");
    expect(getSessionStatusLabel("accepted")).toBe("Aceptada");
    expect(getSessionStatusLabel("rejected")).toBe("Rechazada");
    expect(getSessionStatusLabel("canceled")).toBe("Cancelada");
  });

  it("no debería mostrar nunca el valor crudo en inglés de un estado conocido", () => {
    for (const status of STORED_SESSION_STATUSES) {
      expect(getSessionStatusLabel(status).toLowerCase()).not.toBe(status);
    }
  });

  it("debería devolver tal cual un estado desconocido", () => {
    expect(getSessionStatusLabel("archived")).toBe("archived");
    expect(isStoredSessionStatus("archived")).toBe(false);
  });

  it("debería reconocer solo los cuatro estados que la aplicación escribe", () => {
    expect(STORED_SESSION_STATUSES).toEqual(["requested", "accepted", "rejected", "canceled"]);
    expect(isStoredSessionStatus("cancelled")).toBe(false);
    expect(isStoredSessionStatus("completed")).toBe(false);
  });

  it("debería tener etiqueta de estadísticas para cada clave, incluidas las derivadas", () => {
    expect(SESSION_STATS_LABELS).toEqual({
      requested: "Solicitadas (por responder)",
      unanswered: "Sin respuesta",
      accepted: "Aceptadas (por realizarse)",
      completed: "Completadas",
      rejected: "Rechazadas",
      canceled: "Canceladas",
      other: "Otras",
    });
  });

  describe("plazo para responder", () => {
    const now = new Date("2026-12-20T15:00:00.000Z");
    const at = (iso: string) => new Date(iso);

    it.each([
      ["a 1 h y un milisegundo", "2026-12-20T16:00:00.001Z", false],
      ["justo a 1 h", "2026-12-20T16:00:00.000Z", true],
      ["a menos de 1 h", "2026-12-20T15:59:59.999Z", true],
      ["que ya pasó", "2026-12-19T15:00:00.000Z", true],
    ])("una solicitud %s: ¿sin respuesta?", (_caso, start, unanswered) => {
      expect(isUnansweredRequest("requested", at(start), now)).toBe(unanswered);
      expect(getDisplayStatus("requested", at(start), now)).toBe(
        unanswered ? "unanswered" : "requested"
      );
      // El `where` del servidor es `sessionDateTime > corte`.
      expect(at(start) > getResponseCutoff(now)).toBe(!unanswered);
    });

    it.each(["accepted", "rejected", "canceled", "archived"])(
      "no debería cambiar una sesión con estado %s aunque haya pasado",
      (status) => {
        expect(getDisplayStatus(status, at("2026-12-01T15:00:00.000Z"), now)).toBe(status);
      }
    );

    it("debería mostrar «Sin respuesta» sin tratarlo como un estado guardado", () => {
      expect(getSessionStatusLabel("unanswered")).toBe("Sin respuesta");
      expect(isStoredSessionStatus("unanswered")).toBe(false);
    });
  });

  it("debería abrir el plazo para calificar exactamente 30 días", () => {
    expect(getRatingWindowStart(new Date("2026-12-20T15:00:00.000Z"))).toEqual(
      new Date("2026-11-20T15:00:00.000Z")
    );
  });
});
