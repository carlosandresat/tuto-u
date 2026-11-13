import { describe, expect, it } from "vitest";
import {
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
      requested: "Solicitadas",
      accepted: "Aceptadas (por realizarse)",
      completed: "Completadas",
      rejected: "Rechazadas",
      canceled: "Canceladas",
      other: "Otras",
    });
  });
});
