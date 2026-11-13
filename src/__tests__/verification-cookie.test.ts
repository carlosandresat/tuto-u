import { vi, describe, it, expect, beforeEach } from "vitest";

// Regla del proyecto: toda prueba mockea @/auth y @/lib/db, aunque este
// módulo no los use, para no tocar nunca una base real por accidente.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));

// Almacén de cookies en memoria en lugar del de Next.js.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  })),
}));

import {
  PENDING_VERIFICATION_COOKIE_MAX_AGE_SECONDS,
  decodePendingVerificationValue,
  encodePendingVerificationValue,
  getPendingVerificationEmail,
  setPendingVerificationEmail,
} from "@/lib/verification-cookie";

const COOKIE = "pending_verification_email";
const EMAIL = "ana.lopez@yachaytech.edu.ec";
const SECRET = "secreto-de-prueba";

describe("lib/verification-cookie", () => {
  beforeEach(() => {
    jar.clear();
    process.env.AUTH_SECRET = SECRET;
  });

  it("debería devolver el correo que fijó el servidor", async () => {
    await setPendingVerificationEmail(EMAIL);

    expect(jar.get(COOKIE)).not.toBe(EMAIL);
    expect(await getPendingVerificationEmail()).toBe(EMAIL);
  });

  it("debería devolver null cuando alguien escribe un correo a mano en la cookie", async () => {
    jar.set(COOKIE, "victima@yachaytech.edu.ec");

    expect(await getPendingVerificationEmail()).toBeNull();
  });

  it("debería devolver null cuando se cambia el correo de una cookie firmada", async () => {
    await setPendingVerificationEmail(EMAIL);
    const forged = jar.get(COOKIE)!.replace(EMAIL, "victima@yachaytech.edu.ec");
    jar.set(COOKIE, forged);

    expect(await getPendingVerificationEmail()).toBeNull();
  });

  it("debería devolver null cuando se alarga el plazo sin volver a firmar", async () => {
    const now = Date.now();
    const value = encodePendingVerificationValue(EMAIL, now + 1000, SECRET);
    const mac = value.slice(value.lastIndexOf(".") + 1);
    const extended = `${EMAIL}.${now + 10 * 60 * 60 * 1000}.${mac}`;

    expect(decodePendingVerificationValue(extended, now, SECRET)).toBeNull();
  });

  it("debería devolver null cuando el plazo firmado ya venció, aunque el navegador mande la cookie", () => {
    const now = Date.now();
    const value = encodePendingVerificationValue(EMAIL, now - 1, SECRET);

    expect(decodePendingVerificationValue(value, now, SECRET)).toBeNull();
  });

  it("debería aceptar la cookie hasta el final de su plazo", () => {
    const now = Date.now();
    const value = encodePendingVerificationValue(
      EMAIL,
      now + PENDING_VERIFICATION_COOKIE_MAX_AGE_SECONDS * 1000,
      SECRET
    );

    expect(decodePendingVerificationValue(value, now + 14 * 60 * 1000, SECRET)).toBe(EMAIL);
  });

  it("debería devolver null cuando la firma se hizo con otro secreto", () => {
    const now = Date.now();
    const value = encodePendingVerificationValue(EMAIL, now + 60_000, "otro-secreto");

    expect(decodePendingVerificationValue(value, now, SECRET)).toBeNull();
  });

  it("debería devolver null con valores mal formados", () => {
    const now = Date.now();
    for (const value of ["", ".", "..", "sin-puntos", `${EMAIL}.abc.firma`, `.${now}.firma`]) {
      expect(decodePendingVerificationValue(value, now, SECRET)).toBeNull();
    }
  });

  it("debería devolver null cuando falta AUTH_SECRET", async () => {
    await setPendingVerificationEmail(EMAIL);
    delete process.env.AUTH_SECRET;

    expect(await getPendingVerificationEmail()).toBeNull();
  });
});
