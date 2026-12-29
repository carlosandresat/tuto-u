import type { Prisma } from "@/generated/prisma/client";

/**
 * Cuenta activa: ni eliminada ni suspendida. Archivo puro.
 *
 * Una suspensión sin fecha final dura hasta que un admin la levante. Con fecha,
 * deja de contar al llegar ese instante, sin una tarea programada.
 */
export type SuspensionFields = { suspendedAt: Date | null; suspendedUntil: Date | null };

export const isSuspended = (user: SuspensionFields, now: Date = new Date()): boolean =>
  !!user.suspendedAt &&
  (!user.suspendedUntil || user.suspendedUntil.getTime() > now.getTime());

/**
 * `code` del CredentialsSignin que lanza authorize() con la contraseña correcta de
 * una cuenta suspendida. Auth.js puede ponerlo en la URL: nunca le agregues el motivo.
 */
export const ACCOUNT_SUSPENDED_CODE = "account_suspended";

/** Lo contrario para un `where`: solo suspensiones vigentes. No mira si la cuenta se eliminó. */
export const suspendedAccountWhere = (now: Date = new Date()) =>
  ({
    suspendedAt: { not: null },
    OR: [{ suspendedUntil: null }, { suspendedUntil: { gt: now } }],
  }) satisfies Prisma.UserWhereInput;

/** El mismo criterio para un `where`. Úsalo donde se muestre o se ofrezca a alguien. */
export const activeAccountWhere = (now: Date = new Date()) =>
  ({
    deletedAt: null,
    OR: [{ suspendedAt: null }, { suspendedUntil: { lte: now } }],
  }) satisfies Prisma.UserWhereInput;
