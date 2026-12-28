import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { tx, sendEmail } = vi.hoisted(() => ({
  tx: {
    sessionReport: { updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
    individualSession: { updateMany: vi.fn() },
  },
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/admin", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $transaction: vi.fn() } }));
vi.mock("@/lib/mail", () => ({ sendEmail }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { closeReport } from "@/actions/reports";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";

const values = { reportId: 7, status: "dismissed" as const, notes: "NOTA-INTERNA" };
const reporter = { firstname: "Ana", email: "ana@yachaytech.edu.ec", deletedAt: null };
const report = { sessionId: 10, reporterId: "student1", reporter };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue({ userId: "admin1", email: "admin@yachaytech.edu.ec" });
  vi.mocked(db.$transaction).mockImplementation(((run: any) => run(tx)) as any);
  tx.sessionReport.updateMany.mockResolvedValue({ count: 1 });
  tx.sessionReport.findUniqueOrThrow.mockResolvedValue(report);
  sendEmail.mockResolvedValue({ ok: true });
});

describe("closeReport", () => {
  it("debería rechazar a quien no es admin", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Unauthorized"));

    expect(await closeReport(values)).toEqual({ error: "Usuario NO AUTORIZADO" });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it.each([{ status: "open" }, { status: undefined }, { reportId: 0 }, { notes: "x".repeat(1001) }])(
    "debería rechazar datos inválidos: %o",
    async (overrides) => {
      expect(await closeReport({ ...values, ...overrides } as any)).toHaveProperty("error");
      expect(db.$transaction).not.toHaveBeenCalled();
    }
  );

  it("debería guardar quién y cuándo solo si sigue abierto", async () => {
    expect(await closeReport(values)).toEqual({ success: "Reporte cerrado." });

    expect(tx.sessionReport.updateMany).toHaveBeenCalledWith({
      where: { id: 7, status: "open" },
      data: {
        status: "dismissed",
        resolvedAt: expect.any(Date),
        resolvedById: "admin1",
        adminNotes: "NOTA-INTERNA",
      },
    });
  });

  it("no debería tocar nada ni enviar el correo si otro admin ya lo cerró", async () => {
    tx.sessionReport.updateMany.mockResolvedValue({ count: 0 });

    expect(await closeReport(values)).toEqual({ error: expect.stringContaining("otro admin") });
    expect(tx.individualSession.updateMany).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it.each([
    ["es válido", { status: "resolved" as const }, {}],
    ["es de una tutoría abierta", {}, { sessionId: null }],
  ])("no debería anular ninguna nota si %s", async (_caso, input, row) => {
    tx.sessionReport.findUniqueOrThrow.mockResolvedValue({ ...report, ...row });

    expect(await closeReport({ ...values, ...input })).toHaveProperty("success");
    expect(tx.individualSession.updateMany).not.toHaveBeenCalled();
  });

  it("debería avisar a quien reportó sin decir el resultado ni la nota", async () => {
    await closeReport(values);
    await closeReport({ ...values, status: "resolved", notes: "" });

    const [dismissed, resolved] = sendEmail.mock.calls.map(([payload]) => ({
      ...payload,
      react: renderToStaticMarkup(payload.react),
    }));
    expect(dismissed.to).toBe("ana@yachaytech.edu.ec");
    // El mismo correo con los dos resultados.
    expect(dismissed).toEqual(resolved);
    expect(JSON.stringify(dismissed)).not.toMatch(/NOTA-INTERNA|infundado|válido/i);
  });

  it("no debería escribir a una cuenta eliminada", async () => {
    tx.sessionReport.findUniqueOrThrow.mockResolvedValue({
      ...report,
      reporter: { ...reporter, deletedAt: new Date() },
    });

    expect(await closeReport(values)).toHaveProperty("success");
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("debería confirmar el cierre aunque falle el correo", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    sendEmail.mockResolvedValue({ ok: false, error: "sin cupo" });

    expect(await closeReport(values)).toHaveProperty("success");
    expect(consoleError).toHaveBeenCalled();
  });
});
