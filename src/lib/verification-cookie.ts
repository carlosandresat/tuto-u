import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * No "use server" aquí — src/lib/ nunca la lleva (ver CLAUDE.md). Un setter de
 * cookie exportado desde un módulo con esa directiva quedaría expuesto como
 * endpoint HTTP público, permitiendo que cualquiera fije esta cookie.
 *
 * La cookie dice "este navegador demostró hace poco que conoce la contraseña
 * de esta cuenta (login) o que acaba de crearla (registro)". Solo el servidor
 * la fija, después de esos dos pasos, y va FIRMADA: su valor es
 * `email.expira.hmac`, con HMAC-SHA256 sobre `email.expira` usando
 * AUTH_SECRET. httpOnly no basta: impide que la lea JavaScript, pero no que el
 * propio usuario la edite a mano. Sin firma, cualquiera podía escribir un
 * correo ajeno en la cookie y llamar a resendVerificationCode() o
 * verifyEmailCode() en nombre de esa cuenta.
 *
 * El plazo va dentro del valor firmado y no solo en `maxAge`, porque `maxAge`
 * lo aplica el navegador y un cliente puede ignorarlo.
 */
const PENDING_VERIFICATION_COOKIE = "pending_verification_email";
export const PENDING_VERIFICATION_COOKIE_MAX_AGE_SECONDS = 15 * 60;

const getSecret = (): string => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET no está configurado.");
  }
  return secret;
};

const sign = (payload: string, secret: string): string =>
  createHmac("sha256", secret).update(payload).digest("base64url");

/** Exportada para las pruebas. Arma `email.expira.hmac`. */
export const encodePendingVerificationValue = (
  email: string,
  expiresAtMs: number,
  secret: string = getSecret()
): string => {
  const payload = `${email}.${expiresAtMs}`;
  return `${payload}.${sign(payload, secret)}`;
};

/**
 * Exportada para las pruebas. Devuelve el correo solo si la firma es válida y
 * el plazo no venció; si no, `null`. Se corta desde la derecha porque el
 * correo contiene puntos.
 */
export const decodePendingVerificationValue = (
  value: string,
  nowMs: number = Date.now(),
  secret: string | undefined = process.env.AUTH_SECRET
): string | null => {
  if (!secret) return null;

  const macDot = value.lastIndexOf(".");
  if (macDot <= 0) return null;
  const payload = value.slice(0, macDot);
  const mac = value.slice(macDot + 1);

  const expDot = payload.lastIndexOf(".");
  if (expDot <= 0) return null;
  const email = payload.slice(0, expDot);
  const expiresRaw = payload.slice(expDot + 1);

  const expected = Buffer.from(sign(payload, secret));
  const received = Buffer.from(mac);
  // timingSafeEqual exige el mismo largo; comparar el largo primero no filtra
  // nada útil (el largo de un HMAC base64url es fijo y público).
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return null;
  }

  if (!/^\d+$/.test(expiresRaw)) return null;
  if (Number(expiresRaw) <= nowMs) return null;

  return email;
};

export const setPendingVerificationEmail = async (email: string): Promise<void> => {
  const expiresAtMs = Date.now() + PENDING_VERIFICATION_COOKIE_MAX_AGE_SECONDS * 1000;
  const cookieStore = await cookies();
  cookieStore.set(PENDING_VERIFICATION_COOKIE, encodePendingVerificationValue(email, expiresAtMs), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV !== "development",
    maxAge: PENDING_VERIFICATION_COOKIE_MAX_AGE_SECONDS,
    path: "/",
  });
};

export const getPendingVerificationEmail = async (): Promise<string | null> => {
  const cookieStore = await cookies();
  const value = cookieStore.get(PENDING_VERIFICATION_COOKIE)?.value;
  if (!value) return null;
  return decodePendingVerificationValue(value);
};

export const clearPendingVerificationEmail = async (): Promise<void> => {
  const cookieStore = await cookies();
  cookieStore.delete(PENDING_VERIFICATION_COOKIE);
};
