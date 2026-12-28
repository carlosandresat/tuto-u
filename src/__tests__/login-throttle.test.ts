import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("next-auth", () => ({
  CredentialsSignin: class extends Error {
    code = "credentials";
  },
}));
vi.mock("next-auth/providers/credentials", () => ({ default: vi.fn((c: any) => c) }));

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn() },
    loginThrottle: { deleteMany: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import authConfig from "@/auth.config";
import { ACCOUNT_SUSPENDED_CODE } from "@/lib/account-status";
import {
  LOGIN_BLOCKED_CODE,
  LOGIN_LIMITS,
  clearLoginAttempts,
  getClientIp,
  releaseLoginAttempt,
  reserveLoginAttempt,
} from "@/lib/login-throttle";

const EMAIL = "ana.lopez@yachaytech.edu.ec";
const IP = "203.0.113.7";

/** Valores de texto enviados en el upsert: claves y fechas. */
const sentKeys = (call = 0) =>
  (vi.mocked(db.$queryRaw).mock.calls[call] as any[])
    .slice(1)
    .flatMap((v) => (v?.values ? v.values : [v]))
    .filter((v) => /^[0-9a-f]{64}$/.test(String(v)));

/** La base responde con `attempts` en cada contador enviado, por posición. */
const respondWith = (attemptsFor: (index: number) => number) =>
  vi.mocked(db.$queryRaw).mockImplementation(((...args: any[]) => {
    const keys = args
      .slice(1)
      .flatMap((v) => (v?.values ? v.values : [v]))
      .filter((v) => /^[0-9a-f]{64}$/.test(String(v)));
    return Promise.resolve(keys.map((key, i) => ({ key, attempts: attemptsFor(i) })));
  }) as any);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "secreto-de-prueba");
  vi.stubEnv("EMAIL_VERIFICATION_ENFORCED", "true");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("lib/login-throttle", () => {
  it("debería permitir el intento que llega justo al límite y bloquear el siguiente", async () => {
    respondWith(() => LOGIN_LIMITS.pair.max);
    expect(await reserveLoginAttempt("form", EMAIL, IP)).toBe(true);

    respondWith(() => LOGIN_LIMITS.ip.max + 1);
    expect(await reserveLoginAttempt("form", EMAIL, IP)).toBe(false);
  });

  it("debería bloquear aunque solo uno de los contadores supere su límite", async () => {
    for (const over of [0, 1, 2]) {
      respondWith((i) => (i === over ? LOGIN_LIMITS.ip.max + 1 : 1));
      expect(await reserveLoginAttempt("form", EMAIL, IP)).toBe(false);
    }
  });

  it("NO debería enviar el correo ni la IP en texto", async () => {
    respondWith(() => 1);
    await reserveLoginAttempt("form", EMAIL, IP);
    const sent = JSON.stringify(vi.mocked(db.$queryRaw).mock.calls);
    expect(sent).not.toContain(EMAIL);
    expect(sent).not.toContain(IP);
    expect(sentKeys()).toHaveLength(3);
  });

  it("debería usar los mismos contadores aunque cambien las mayúsculas del correo", async () => {
    respondWith(() => 1);
    await reserveLoginAttempt("form", EMAIL, IP);
    await reserveLoginAttempt("form", ` ${EMAIL.toUpperCase()} `, IP);
    expect(sentKeys(1)).toEqual(sentKeys(0));
  });

  it("debería llevar cuentas separadas para el formulario, la API y eliminar la cuenta", async () => {
    respondWith(() => 1);
    await reserveLoginAttempt("form", EMAIL, IP);
    await reserveLoginAttempt("api", EMAIL, IP);
    await reserveLoginAttempt("delete", EMAIL, IP);
    expect(new Set([0, 1, 2].flatMap((call) => sentKeys(call))).size).toBe(9);
  });

  it("debería omitir el contador por IP cuando no se conoce", async () => {
    respondWith(() => 1);
    await reserveLoginAttempt("form", EMAIL, null);
    expect(sentKeys()).toHaveLength(2);
  });

  it("debería dejar pasar cuando falla la base", async () => {
    vi.mocked(db.$queryRaw).mockRejectedValue(new Error("sin conexión"));
    expect(await reserveLoginAttempt("form", EMAIL, IP)).toBe(true);
  });

  it("debería descontar uno de la IP, sin reiniciarla, al entrar bien", async () => {
    await releaseLoginAttempt("form", EMAIL, IP);
    expect(db.loginThrottle.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { attempts: { decrement: 1 } } })
    );
    const where = vi.mocked(db.loginThrottle.deleteMany).mock.calls[0][0]!.where as any;
    const ipKey = (vi.mocked(db.loginThrottle.updateMany).mock.calls[0][0].where as any).key;
    expect(where.OR[0].key.in).toHaveLength(2);
    expect(where.OR[0].key.in).not.toContain(ipKey);
  });

  it("debería reiniciar todas las vías al restablecer la contraseña", async () => {
    await clearLoginAttempts(EMAIL, IP);
    const where = vi.mocked(db.loginThrottle.deleteMany).mock.calls[0][0]!.where as any;
    expect(new Set(where.key.in).size).toBe(6);
  });

  it("NO debería lanzar si falla la limpieza", async () => {
    vi.mocked(db.loginThrottle.deleteMany).mockRejectedValue(new Error("x"));
    await expect(releaseLoginAttempt("form", EMAIL, IP)).resolves.toBeUndefined();
    await expect(clearLoginAttempts(EMAIL, IP)).resolves.toBeUndefined();
  });

  it("debería leer la IP de x-real-ip y, si falta, de x-forwarded-for", () => {
    expect(getClientIp(new Headers({ "x-real-ip": IP, "x-forwarded-for": "1.1.1.1" }))).toBe(IP);
    expect(getClientIp(new Headers({ "x-forwarded-for": `${IP}, 10.0.0.1` }))).toBe(IP);
    expect(getClientIp(new Headers())).toBeNull();
  });
});

describe("authorize - POST directo a la API de autenticación", () => {
  const authorize = (password: string) =>
    (authConfig.providers[0] as any).authorize(
      { email: EMAIL, password },
      new Request("https://tutou.app/api/auth/callback/credentials", {
        headers: { "x-real-ip": IP },
      })
    );

  it("NO debería consultar la cuenta ni comparar la contraseña cuando hay bloqueo", async () => {
    respondWith(() => LOGIN_LIMITS.ip.max + 1);
    const compare = vi.spyOn(bcrypt, "compare");
    await expect(authorize("password123")).rejects.toMatchObject({ code: LOGIN_BLOCKED_CODE });
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(compare).not.toHaveBeenCalled();
    compare.mockRestore();
  });

  it("debería liberar el intento solo si la contraseña es correcta", async () => {
    respondWith(() => 1);
    const user = {
      id: "u1",
      email: EMAIL,
      password: await bcrypt.hash("password123", 4),
      emailVerified: new Date(),
    };
    vi.mocked(db.user.findUnique).mockResolvedValue(user as any);

    expect(await authorize("incorrecta")).toBeNull();
    expect(db.loginThrottle.deleteMany).not.toHaveBeenCalled();

    expect(await authorize("password123")).toEqual(user);
    expect(db.loginThrottle.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("debería rechazar una cuenta suspendida y decirlo solo con la contraseña correcta", async () => {
    respondWith(() => 1);
    const user = {
      id: "u1",
      email: EMAIL,
      password: await bcrypt.hash("password123", 4),
      emailVerified: new Date(),
      suspendedAt: new Date(Date.now() - 60_000),
      suspendedUntil: null as Date | null,
      suspensionReason: "MOTIVO-PRIVADO",
    };
    vi.mocked(db.user.findUnique).mockResolvedValue(user as any);

    expect(await authorize("incorrecta")).toBeNull();
    const error: any = await authorize("password123").catch((e: unknown) => e);
    expect(error.code).toBe(ACCOUNT_SUSPENDED_CODE);
    expect(JSON.stringify([error, error.message])).not.toContain("MOTIVO-PRIVADO");

    // Al vencer, entra sin que nadie haga nada.
    user.suspendedUntil = new Date(Date.now() - 1_000);
    expect(await authorize("password123")).toEqual(user);
  });
});
