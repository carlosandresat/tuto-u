import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

// Aquí se prueba src/auth.ts en sí, así que en lugar de mockear @/auth se
// mockea el paquete next-auth: NextAuth(config) guarda la config para poder
// llamar al callback jwt directamente. El paquete real carga next/server, que
// no existe bajo el entorno "node" de vitest.
const captured = vi.hoisted(() => ({ config: undefined as any }));
vi.mock("next-auth", () => ({
  default: vi.fn((config: any) => {
    captured.config = config;
    return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() };
  }),
}));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: vi.fn(() => ({})) }));
vi.mock("next-auth/providers/credentials", () => ({ default: vi.fn((c: any) => c) }));

vi.mock("@/lib/db", () => {
  const db = {
    user: { findUnique: vi.fn(), update: vi.fn((args: any) => ({ op: "update", args })) },
    passwordResetToken: {
      findUnique: vi.fn(),
      delete: vi.fn((args: any) => ({ op: "delete", args })),
    },
    $transaction: vi.fn(),
  };
  return { db };
});

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("@/lib/login-throttle", () => ({
  clearLoginAttempts: vi.fn(),
  getClientIp: vi.fn(() => null),
}));

import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { clearLoginAttempts } from "@/lib/login-throttle";
import "@/auth";
import authConfig, {
  SESSION_MAX_AGE_SECONDS,
  validateTokenAgainstPasswordChange,
} from "@/auth.config";
import { newPassword } from "@/actions/new-password";
import { TERMS_VERSION } from "@/lib/legal";

const jwtCallback = (args: any) => captured.config.callbacks.jwt(args);

describe("auth - sesiones tras un cambio de contraseña", () => {
  beforeEach(() => {
    vi.mocked(db.user.findUnique).mockReset();
  });

  it("debería fijar una sesión de 7 días", () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(7 * 24 * 60 * 60);
    expect(captured.config.session).toEqual({
      strategy: "jwt",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  });

  it("debería compartir el callback jwt con el proxy, que usa solo auth.config", () => {
    // Si el callback viviera solo en auth.ts, el proxy daría por buena una
    // sesión invalidada y la página fallaría con un 500 en vez de ir al login.
    expect(authConfig.callbacks?.jwt).toBeTypeOf("function");
    expect(captured.config.callbacks.jwt).toBe(authConfig.callbacks?.jwt);
  });

  it("debería conservar el callback session que copia el id del usuario", () => {
    const session = captured.config.callbacks.session({
      token: { sub: "u1" },
      session: { user: {} },
    });
    expect(session.user.id).toBe("u1");
  });

  it("debería marcar authTimeMs al iniciar sesión sin consultar la base", async () => {
    const before = Date.now();
    const token = await jwtCallback({ token: { sub: "u1" }, user: { id: "u1" } });

    expect(token.authTimeMs).toBeGreaterThanOrEqual(before);
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it("debería invalidar la sesión iniciada antes del cambio de contraseña", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      passwordChangedAt: new Date(2_000),
    } as any);

    // iat "reciente" a propósito: el proxy vuelve a firmar el token en cada
    // petición, así que iat no sirve para saber cuándo se inició la sesión.
    const result = await jwtCallback({
      token: { sub: "u1", authTimeMs: 1_000, iat: Math.floor(Date.now() / 1000) },
    });

    expect(result).toBeNull();
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { id: "u1" },
      select: {
        passwordChangedAt: true,
        termsVersion: true,
        deletedAt: true,
        suspendedAt: true,
        suspendedUntil: true,
      },
    });
  });

  it("debería mantener la sesión iniciada después del cambio", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      passwordChangedAt: new Date(1_000),
    } as any);
    const token = { sub: "u1", authTimeMs: 2_000 };

    expect(await validateTokenAgainstPasswordChange(token)).toBe(token);
  });

  it("debería mantener la sesión si la contraseña nunca cambió", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({ passwordChangedAt: null } as any);
    const token = { sub: "u1" };

    expect(await validateTokenAgainstPasswordChange(token)).toBe(token);
  });

  it("debería invalidar un token viejo sin authTimeMs cuando la contraseña ya cambió", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      passwordChangedAt: new Date(1_000),
    } as any);

    expect(await validateTokenAgainstPasswordChange({ sub: "u1" })).toBeNull();
  });

  it("debería invalidar la sesión cuando la cuenta ya no existe", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue(null);

    expect(await validateTokenAgainstPasswordChange({ sub: "u1", authTimeMs: 1 })).toBeNull();
  });

  it("debería invalidar la sesión cuando la cuenta fue eliminada", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      passwordChangedAt: null,
      deletedAt: new Date(),
    } as any);

    expect(
      await validateTokenAgainstPasswordChange({ sub: "u1", authTimeMs: Date.now() })
    ).toBeNull();
  });

  it.each([
    ["sin fecha final", null, false],
    ["con una fecha futura", new Date(Date.now() + 60_000), false],
    ["ya vencida", new Date(Date.now() - 60_000), true],
  ])("debería revisar en cada petición una suspensión %s", async (_caso, suspendedUntil, valid) => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      passwordChangedAt: null,
      deletedAt: null,
      suspendedAt: new Date(Date.now() - 120_000),
      suspendedUntil,
    } as any);
    // La sesión empezó antes de la suspensión.
    const token = { sub: "u1", authTimeMs: Date.now() - 300_000 };

    expect(await jwtCallback({ token })).toBe(valid ? token : null);
  });

  it("debería mantener la sesión si la base falla, sin lanzar", async () => {
    vi.mocked(db.user.findUnique).mockRejectedValue(new Error("db caída"));
    const token = { sub: "u1", authTimeMs: 1 };

    expect(await validateTokenAgainstPasswordChange(token)).toBe(token);
  });

  it.each([
    [null, false],
    ["2020-01-01", false],
    [TERMS_VERSION, true],
  ])("debería llevar al proxy si se aceptó la versión vigente de los términos (%s -> %s)", async (termsVersion, expected) => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      passwordChangedAt: null,
      termsVersion,
    } as any);

    const token = await jwtCallback({ token: { sub: "u1" } });
    const session = await authConfig.callbacks.session({ session: { user: {} }, token } as any);

    expect(session.termsAccepted).toBe(expected);
  });

  it("NO debería afirmar que faltan los términos si la base falla", async () => {
    vi.mocked(db.user.findUnique).mockRejectedValue(new Error("db caída"));

    const token = await jwtCallback({ token: { sub: "u1" } });
    const session = await authConfig.callbacks.session({ session: { user: {} }, token } as any);

    expect(session.termsAccepted).toBeUndefined();
  });

  it("debería dejar pasar un token sin sub sin consultar la base", async () => {
    const token = {};

    expect(await validateTokenAgainstPasswordChange(token)).toBe(token);
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });
});

describe("actions/new-password", () => {
  beforeEach(() => {
    vi.mocked(db.user.findUnique).mockReset();
    vi.mocked(db.passwordResetToken.findUnique).mockReset();
    vi.mocked(db.$transaction).mockReset();
    vi.mocked(clearLoginAttempts).mockReset();
    vi.mocked(db.passwordResetToken.findUnique).mockResolvedValue({
      id: "t1",
      email: "ana.lopez@yachaytech.edu.ec",
      token: "abc",
      expires: new Date(Date.now() + 60_000),
    } as any);
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1" } as any);
    vi.mocked(db.$transaction).mockResolvedValue([] as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("debería guardar passwordChangedAt junto con la contraseña y borrar el token", async () => {
    const before = Date.now();

    const result = await newPassword({ password: "nueva12345" }, "abc");

    expect(result).toEqual({ success: "¡Contraseña actualizada!" });
    const [ops] = vi.mocked(db.$transaction).mock.calls[0] as any;
    const update = ops.find((op: any) => op.op === "update").args;
    expect(update.where).toEqual({ id: "u1" });
    expect(update.data.passwordChangedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(update.data.password).not.toBe("nueva12345");
    expect(ops.find((op: any) => op.op === "delete").args).toEqual({ where: { id: "t1" } });
    expect(clearLoginAttempts).toHaveBeenCalledTimes(1);
  });

  it("debería dar el error de token inválido si otro envío del mismo enlace lo gastó antes", async () => {
    vi.mocked(db.$transaction).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("No record was found for a delete.", {
        code: "P2025",
        clientVersion: "test",
      })
    );

    const result = await newPassword({ password: "nueva12345" }, "abc");

    expect(result).toEqual({ error: "¡Token inválido!" });
    expect(clearLoginAttempts).not.toHaveBeenCalled();
  });

  it.each([
    ["al leer el enlace", () => vi.mocked(db.passwordResetToken.findUnique)],
    ["al buscar el usuario", () => vi.mocked(db.user.findUnique)],
    ["al guardar", () => vi.mocked(db.$transaction)],
  ])("debería devolver un error, sin lanzar, si la base falla %s", async (_caso, getMock) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    (getMock() as any).mockRejectedValue(new Error("connection lost"));

    const result = await newPassword({ password: "nueva12345" }, "abc");

    expect(result).toEqual({
      error: "No se pudo cambiar la contraseña. Inténtalo de nuevo.",
    });
    expect(consoleError).toHaveBeenCalled();
  });

  it("debería dar el error de token inválido, sin registrar nada, si el enlace no existe", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(db.passwordResetToken.findUnique).mockResolvedValue(null);

    const result = await newPassword({ password: "nueva12345" }, "abc");

    expect(result).toEqual({ error: "¡Token inválido!" });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it.each([
    ["clearLoginAttempts", () => vi.mocked(clearLoginAttempts).mockRejectedValue(new Error("db caída"))],
    ["headers()", () => vi.mocked(headers).mockRejectedValueOnce(new Error("sin petición"))],
  ])("debería confirmar el cambio aunque después falle %s", async (_caso, fail) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    fail();

    const result = await newPassword({ password: "nueva12345" }, "abc");

    expect(result).toEqual({ success: "¡Contraseña actualizada!" });
    expect(consoleError).toHaveBeenCalled();
  });
});
