import { createHmac } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { normalizeEmail } from "@/lib/email";

/**
 * Límite de intentos de contraseña: al iniciar sesión y al eliminar la cuenta.
 * No "use server" aquí (ver CLAUDE.md).
 *
 * Cada intento se cuenta ANTES de comparar la contraseña, con un upsert atómico:
 * así mil peticiones simultáneas no pueden pasar todas antes de que se anote la
 * primera. Si la contraseña era correcta, `releaseLoginAttempt` lo descuenta.
 *
 * Se cuenta igual exista o no la cuenta: si no, el bloqueo revelaría qué
 * correos están registrados.
 */

const MINUTE_MS = 60 * 1000;

export const LOGIN_LIMITS = {
  /** Un correo desde una IP: alguien adivinando la contraseña de una cuenta. */
  pair: { max: 10, windowMs: 15 * MINUTE_MS },
  /** Un correo desde cualquier IP: el mismo ataque repartido entre varias. */
  account: { max: 50, windowMs: 60 * MINUTE_MS },
  /** Una IP contra muchas cuentas. Alto porque un campus puede compartir IP. */
  ip: { max: 300, windowMs: 15 * MINUTE_MS },
} as const;

/** `code` del CredentialsSignin que lanza authorize() cuando hay bloqueo. */
export const LOGIN_BLOCKED_CODE = "too_many_attempts";

export const LOGIN_BLOCKED_MESSAGE =
  "Demasiados intentos. Espera unos minutos o restablece tu contraseña.";

/**
 * Cada lugar que compara la contraseña lleva su propia cuenta. Para entrar hay dos:
 * "form" es login() y "api" es authorize(), al que también se llega con un POST
 * directo a /api/auth/callback/credentials. Un login normal pasa por ambas; con
 * un solo contador se anotaría dos veces. "delete" es deleteAccount(): va aparte
 * para que fallar ahí no impida iniciar sesión, ni al revés.
 */
type LoginScope = "form" | "api" | "delete";
const SCOPES: LoginScope[] = ["form", "api", "delete"];

/**
 * IP del cliente. En Vercel la plataforma fija estos encabezados y descarta los
 * que mande el cliente. En otro alojamiento hay que comprobarlo: si el cliente
 * los controla, puede esquivar los límites por IP.
 */
export const getClientIp = (headers: Headers): string | null =>
  headers.get("x-real-ip")?.trim() ||
  headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  null;

/** HMAC, no hash simple: correos e IP son tan predecibles que un hash se revierte probando. */
const hashKey = (...parts: string[]): string => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Falta AUTH_SECRET");
  return createHmac("sha256", secret).update(JSON.stringify(["login", ...parts])).digest("hex");
};

const pairKey = (scope: LoginScope, email: string, ip: string | null) =>
  hashKey(scope, "pair", email, ip ?? "");
const accountKey = (scope: LoginScope, email: string) => hashKey(scope, "account", email);
const ipKey = (scope: LoginScope, ip: string) => hashKey(scope, "ip", ip);

/** Las columnas son `timestamp` sin zona, en UTC. */
const sqlDate = (ms: number) => Prisma.sql`${new Date(ms).toISOString()}::timestamp`;

/**
 * Anota un intento. Devuelve false si ya se superó algún límite; en ese caso no
 * se debe comparar la contraseña.
 *
 * Si la base falla devuelve true: el límite no debe dejar a todos fuera.
 */
export const reserveLoginAttempt = async (
  scope: LoginScope,
  rawEmail: string,
  ip: string | null
): Promise<boolean> => {
  try {
    const email = normalizeEmail(rawEmail);
    const now = Date.now();
    const buckets: { key: string; max: number; windowMs: number }[] = [
      { key: pairKey(scope, email, ip), ...LOGIN_LIMITS.pair },
      { key: accountKey(scope, email), ...LOGIN_LIMITS.account },
    ];
    if (ip) buckets.push({ key: ipKey(scope, ip), ...LOGIN_LIMITS.ip });
    // Mismo orden siempre, para que dos peticiones no se bloqueen entre sí.
    buckets.sort((a, b) => (a.key < b.key ? -1 : 1));

    // Ventana fija: insistir durante el bloqueo no lo alarga.
    const rows = await db.$queryRaw<{ key: string; attempts: number }[]>`
      INSERT INTO "login_throttles" AS t ("key", "attempts", "expires_at")
      VALUES ${Prisma.join(
        buckets.map((b) => Prisma.sql`(${b.key}, 1, ${sqlDate(now + b.windowMs)})`)
      )}
      ON CONFLICT ("key") DO UPDATE SET
        "attempts" = CASE WHEN t."expires_at" <= ${sqlDate(now)} THEN 1 ELSE t."attempts" + 1 END,
        "expires_at" = CASE WHEN t."expires_at" <= ${sqlDate(now)} THEN EXCLUDED."expires_at" ELSE t."expires_at" END
      RETURNING "key", "attempts"`;

    const attempts = new Map(rows.map((row) => [row.key, row.attempts]));
    return buckets.every((b) => (attempts.get(b.key) ?? 0) <= b.max);
  } catch (error) {
    console.error("[login-throttle] No se pudo contar el intento", error);
    return true;
  }
};

/**
 * Tras una contraseña correcta: reinicia los contadores de la cuenta y descuenta
 * este intento de la IP. La IP no se reinicia: quien ataca podría entrar con su
 * propia cuenta cada tanto para no llegar nunca al límite. De paso borra las
 * filas vencidas. Nunca lanza.
 */
export const releaseLoginAttempt = async (
  scope: LoginScope,
  rawEmail: string,
  ip: string | null
): Promise<void> => {
  try {
    const email = normalizeEmail(rawEmail);
    await db.loginThrottle.deleteMany({
      where: {
        OR: [
          { key: { in: [pairKey(scope, email, ip), accountKey(scope, email)] } },
          { expiresAt: { lt: new Date() } },
        ],
      },
    });
    if (ip) {
      await db.loginThrottle.updateMany({
        where: { key: ipKey(scope, ip), attempts: { gt: 0 } },
        data: { attempts: { decrement: 1 } },
      });
    }
  } catch (error) {
    console.error("[login-throttle] No se pudo liberar el intento", error);
  }
};

/** Tras restablecer la contraseña: quien quedó bloqueado puede entrar ya. Nunca lanza. */
export const clearLoginAttempts = async (rawEmail: string, ip: string | null): Promise<void> => {
  try {
    const email = normalizeEmail(rawEmail);
    await db.loginThrottle.deleteMany({
      where: {
        key: { in: SCOPES.flatMap((s) => [pairKey(s, email, ip), accountKey(s, email)]) },
      },
    });
  } catch (error) {
    console.error("[login-throttle] No se pudieron reiniciar los intentos", error);
  }
};
