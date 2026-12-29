import { beforeEach, describe, expect, it, vi } from "vitest";

const { tx } = vi.hoisted(() => ({
  tx: { $executeRaw: vi.fn(), user: { findUnique: vi.fn(), update: vi.fn() } },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    openSession: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { auth } from "@/auth";
import {
  cancelSuspendedTutorSession,
  findAccounts,
  liftSuspension,
  suspendAccount,
} from "@/actions/suspensions";
import { getSuspendedAccounts, searchAccounts } from "@/data/admin-users";
import { db } from "@/lib/db";
import { parseAppDateTimeInput } from "@/schemas/suspensions";

const values = { userId: "u1", reason: "  Acoso a otra persona  ", until: "" };
const person = {
  id: "u1",
  email: "ana.lopez@yachaytech.edu.ec",
  deletedAt: null,
  suspendedAt: null,
  suspendedUntil: null,
};

/** La sesión es de esta cuenta; requireAdmin() lee su correo de la base. */
const signInWithEmail = (email: string) => {
  vi.mocked(auth).mockResolvedValue({ user: { id: "admin1" } } as any);
  vi.mocked(db.user.findUnique).mockResolvedValue({ email } as any);
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ADMIN_EMAILS", "uno@yachaytech.edu.ec, Dos@yachaytech.edu.ec");
  signInWithEmail("uno@yachaytech.edu.ec");
  vi.mocked(db.$transaction).mockImplementation(((run: any) => run(tx)) as any);
  tx.user.findUnique.mockResolvedValue(person);
});

describe("permisos", () => {
  it.each([
    ["sin sesión", () => vi.mocked(auth).mockResolvedValue(null as any)],
    ["sin ser admin", () => signInWithEmail("ana.lopez@yachaytech.edu.ec")],
  ])("no debería permitir nada %s", async (_caso, arrange) => {
    arrange();
    const unauthorized = { error: "Usuario NO AUTORIZADO" };

    expect(await suspendAccount(values)).toEqual(unauthorized);
    expect(await liftSuspension({ userId: "u1" })).toEqual(unauthorized);
    expect(await findAccounts({ query: "ana" })).toEqual(unauthorized);
    expect(await cancelSuspendedTutorSession(1)).toEqual(unauthorized);
    await expect(searchAccounts("ana")).rejects.toThrow("Unauthorized");
    await expect(getSuspendedAccounts()).rejects.toThrow("Unauthorized");

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.user.updateMany).not.toHaveBeenCalled();
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(db.openSession.findUnique).not.toHaveBeenCalled();
  });
});

describe("suspendAccount", () => {
  it("debería tomar el candado de la agenda antes de guardar", async () => {
    expect(await suspendAccount({ ...values, until: "2999-01-05T18:00" })).toEqual({
      success: "La cuenta quedó suspendida.",
    });

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: {
        suspendedAt: expect.any(Date),
        suspendedUntil: new Date("2999-01-05T23:00:00Z"),
        suspensionReason: "Acoso a otra persona",
      },
    });
    const [lockOrder] = tx.$executeRaw.mock.invocationCallOrder;
    expect(lockOrder).toBeLessThan(tx.user.findUnique.mock.invocationCallOrder[0]);
  });

  it.each([
    ["la propia cuenta", { id: "admin1" }, /tu propia cuenta/],
    ["otro admin", { email: "dos@yachaytech.edu.ec" }, /otro admin/],
    ["una cuenta eliminada", { email: null, deletedAt: new Date() }, /eliminada/],
    ["una cuenta ya suspendida", { suspendedAt: new Date() }, /ya está suspendida/],
  ])("no debería suspender %s", async (_caso, overrides, message) => {
    tx.user.findUnique.mockResolvedValue({ ...person, ...overrides });

    expect(await suspendAccount(values)).toEqual({ error: expect.stringMatching(message) });
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("debería poder suspender de nuevo cuando la anterior venció", async () => {
    tx.user.findUnique.mockResolvedValue({
      ...person,
      suspendedAt: new Date(0),
      suspendedUntil: new Date(1),
    });

    expect(await suspendAccount(values)).toHaveProperty("success");
  });

  it.each([
    ["sin motivo", { reason: "     " }, /motivo/],
    ["con una fecha pasada", { until: "2020-01-05T18:00" }, /futura/],
    ["con una fecha que no existe", { until: "2999-02-31T18:00" }, /inválida/],
    ["con una fecha en otro formato", { until: "2999-01-05T18:00:00Z" }, /inválida/],
  ])("debería rechazarla %s", async (_caso, overrides, message) => {
    expect(await suspendAccount({ ...values, ...overrides })).toEqual({
      error: expect.stringMatching(message),
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe("liftSuspension", () => {
  it("debería avisar si la suspensión ya no estaba vigente", async () => {
    vi.mocked(db.user.updateMany).mockResolvedValue({ count: 0 });
    expect(await liftSuspension({ userId: "u1" })).toEqual({
      error: "Esta cuenta ya no está suspendida.",
    });
  });
});

describe("cancelSuspendedTutorSession", () => {
  it("debería rechazar un id inválido sin tocar la base", async () => {
    for (const id of [0, -1, 1.5, "1", undefined, { gt: 0 }]) {
      expect(await cancelSuspendedTutorSession(id as any)).toHaveProperty("error");
    }
    expect(db.openSession.findUnique).not.toHaveBeenCalled();
  });

  it("debería devolver un error, sin lanzar, si falla la base", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(db.openSession.findUnique).mockRejectedValue(new Error("db caída"));

    expect(await cancelSuspendedTutorSession(1)).toHaveProperty("error");
  });
});

describe("parseAppDateTimeInput", () => {
  it("debería leer la hora como hora de Ecuador", () => {
    // 21:00 en Ecuador ya es el día siguiente en UTC.
    expect(parseAppDateTimeInput("2027-01-31T21:00")).toEqual(new Date("2027-02-01T02:00:00Z"));
  });
});
