import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/report-mail", () => ({ notifyAdminsOfNewReport: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $transaction: vi.fn() } }));

import { rateOpenSession, reportOpenSession } from "@/actions/open-session-feedback";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { notifyAdminsOfNewReport } from "@/lib/report-mail";

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(auth).mockResolvedValue({ user: { id: "ana" } } as any);
});

// Permisos, plazos y carreras: tests/db/open-session-feedback.test.ts.
describe("calificar y reportar una tutoría abierta", () => {
  it("debería rechazar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    const error = { error: "Debes iniciar sesión para realizar esta acción." };
    expect(await rateOpenSession(1, 5, undefined)).toEqual(error);
    expect(await reportOpenSession(1, "Motivo")).toEqual(error);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("debería rechazar un id inválido", async () => {
    for (const id of [0, -1, 1.5, "1", undefined, { gt: 0 }]) {
      expect(await rateOpenSession(id as any, 5, undefined)).toHaveProperty("error");
      expect(await reportOpenSession(id as any, "Motivo")).toHaveProperty("error");
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("debería validar la nota, el comentario y la descripción", async () => {
    for (const rate of [-0.5, 5.5, 4.2, NaN, "5"]) {
      expect(await rateOpenSession(1, rate as any, undefined)).toHaveProperty("error");
    }
    expect(await rateOpenSession(1, 5, "a".repeat(81))).toHaveProperty("error");
    for (const description of ["", "   ", "a".repeat(121)]) {
      expect(await reportOpenSession(1, description)).toHaveProperty("error");
    }
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("debería devolver un error, sin lanzar ni avisar a nadie, si falla la base", async () => {
    vi.mocked(db.$transaction).mockRejectedValue(new Error("db caída"));
    expect(await rateOpenSession(1, 5, undefined)).toHaveProperty("error");
    expect(await reportOpenSession(1, "Motivo")).toHaveProperty("error");
    expect(notifyAdminsOfNewReport).not.toHaveBeenCalled();
  });
});
