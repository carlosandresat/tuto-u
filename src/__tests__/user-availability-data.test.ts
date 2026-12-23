import { beforeEach, describe, expect, it, vi } from "vitest";
import { getUserAvailability } from "@/data/user-configuration";
import { auth } from "@/auth";
import { db } from "@/lib/db";

vi.mock("@/lib/db", () => ({ db: { tutorAvailability: { findMany: vi.fn() } } }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

describe("getUserAvailability", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
  });

  it("debería rechazar sin sesión y no leer la base", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    await expect(getUserAvailability()).rejects.toThrow("Unauthorized");
    expect(db.tutorAvailability.findMany).not.toHaveBeenCalled();
  });

  it("debería devolver solo el horario de quien tiene la sesión", async () => {
    const rows = [{ dayOfWeek: 1, timeSlot: 21 }];
    vi.mocked(db.tutorAvailability.findMany).mockResolvedValue(rows as any);

    expect(await getUserAvailability()).toEqual(rows);
    expect(db.tutorAvailability.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tutorId: "user123" } })
    );
  });

  // Con una lista vacía, el formulario mostraría una semana sin horas y al
  // guardar borraría el horario real.
  it("debería propagar un fallo de la base en lugar de devolver un horario vacío", async () => {
    vi.mocked(db.tutorAvailability.findMany).mockRejectedValue(new Error("sin conexión"));
    await expect(getUserAvailability()).rejects.toThrow("sin conexión");
  });
});
