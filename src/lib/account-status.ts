import type { Prisma } from "@/generated/prisma/client";

/**
 * Cuenta activa: ni eliminada ni suspendida. Archivo puro.
 *
 * Una suspensión sin fecha final dura hasta que un admin la levante. Con fecha,
 * deja de contar al llegar ese instante, sin una tarea programada.
 */
export type SuspensionFields = { suspendedAt: Date | null; suspendedUntil: Date | null };

export const isSuspended = (user: SuspensionFields, now: Date = new Date()): boolean =>
  user.suspendedAt !== null &&
  (user.suspendedUntil === null || user.suspendedUntil.getTime() > now.getTime());

/** El mismo criterio para un `where`. Úsalo donde se muestre o se ofrezca a alguien. */
export const activeAccountWhere = (now: Date = new Date()) =>
  ({
    deletedAt: null,
    OR: [{ suspendedAt: null }, { suspendedUntil: { lte: now } }],
  }) satisfies Prisma.UserWhereInput;
