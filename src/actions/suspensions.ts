"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { searchAccounts } from "@/data/admin-users";
import { isSuspended, suspendedAccountWhere } from "@/lib/account-status";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { getSuspensionBlocker, type ModeratedAccount } from "@/lib/moderated-account";
import { cancelAndNotify, describeCancellation } from "@/lib/open-session-cancellation";
import { withTutorScheduleLock } from "@/lib/tutor-schedule-lock";
import { CancelOpenSessionSchema } from "@/schemas/open-sessions";
import {
  AccountSearchSchema,
  LiftSuspensionSchema,
  SuspendAccountSchema,
  parseAppDateTimeInput,
} from "@/schemas/suspensions";

export type SuspensionActionResult = { success: string } | { error: string };

const UNAUTHORIZED_ERROR = "Usuario NO AUTORIZADO";
const SYSTEM_ERROR = "Hubo un error en el sistema. Inténtalo de nuevo.";

async function authorize(): Promise<{ userId: string } | null> {
  try {
    return await requireAdmin();
  } catch {
    return null;
  }
}

const revalidateModeration = () => {
  revalidatePath("/admin/users");
  revalidatePath("/admin/reports");
};

/**
 * Suspende una cuenta. No cancela ninguna tutoría. La sesión que tenga abierta
 * deja de valer en su siguiente petición (ver src/auth.config.ts).
 *
 * Toma el candado de la agenda de esa persona: una solicitud simultánea o entra
 * antes, o ya ve la suspensión y se rechaza.
 */
export const suspendAccount = async (
  values: z.infer<typeof SuspendAccountSchema>
): Promise<SuspensionActionResult> => {
  const admin = await authorize();
  if (!admin) return { error: UNAUTHORIZED_ERROR };

  const parsed = SuspendAccountSchema.safeParse(values);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Campos inválidos" };
  }
  const { userId, reason, until } = parsed.data;

  try {
    const error = await withTutorScheduleLock(userId, async (tx) => {
      const account = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          deletedAt: true,
          suspendedAt: true,
          suspendedUntil: true,
        },
      });
      if (!account) return "La cuenta no existe.";

      const blocker = getSuspensionBlocker(account, admin.userId);
      if (blocker) return blocker;
      if (isSuspended(account)) {
        return "Esta cuenta ya está suspendida. Para cambiar el motivo o la fecha, levanta antes la suspensión.";
      }

      await tx.user.update({
        where: { id: userId },
        data: {
          suspendedAt: new Date(),
          suspendedUntil: parseAppDateTimeInput(until),
          suspensionReason: reason,
        },
      });
      return null;
    });
    if (error) return { error };
  } catch (error) {
    console.error("Failed to suspend the account:", error);
    return { error: SYSTEM_ERROR };
  }

  revalidateModeration();
  return { success: "La cuenta quedó suspendida." };
};

/** Levanta una suspensión vigente. La persona puede entrar de inmediato. */
export const liftSuspension = async (
  values: z.infer<typeof LiftSuspensionSchema>
): Promise<SuspensionActionResult> => {
  if (!(await authorize())) return { error: UNAUTHORIZED_ERROR };

  const parsed = LiftSuspensionSchema.safeParse(values);
  if (!parsed.success) return { error: "Campos inválidos" };

  try {
    const { count } = await db.user.updateMany({
      where: { id: parsed.data.userId, ...suspendedAccountWhere() },
      data: { suspendedAt: null, suspendedUntil: null, suspensionReason: null },
    });
    if (count === 0) return { error: "Esta cuenta ya no está suspendida." };
  } catch (error) {
    console.error("Failed to lift the suspension:", error);
    return { error: SYSTEM_ERROR };
  }

  revalidateModeration();
  return { success: "Se levantó la suspensión." };
};

/**
 * Cancela una tutoría abierta de un tutor suspendido, que no puede entrar a hacerlo.
 * Las de un tutor activo las cancela solo él. Si la suspensión se levanta mientras
 * tanto, no se cancela.
 */
export const cancelSuspendedTutorSession = async (
  openSessionId: number,
  reason?: string
): Promise<SuspensionActionResult> => {
  if (!(await authorize())) return { error: UNAUTHORIZED_ERROR };

  const parsed = CancelOpenSessionSchema.safeParse({ openSessionId, reason });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Campos inválidos" };
  }
  const id = parsed.data.openSessionId;

  let canceled;
  try {
    // Solo para saber qué candado tomar: el tutor de una sesión no cambia.
    const target = await db.openSession.findUnique({ where: { id }, select: { tutorId: true } });
    canceled =
      target &&
      (await cancelAndNotify({
        id,
        tutorId: target.tutorId,
        tutor: suspendedAccountWhere,
        reason: parsed.data.reason || null,
        canceledBy: "admin",
      }));
  } catch (error) {
    console.error("Failed to cancel the open session of a suspended tutor:", error);
    return { error: SYSTEM_ERROR };
  }
  if (!canceled) {
    return {
      error: "Ya no se puede cancelar: empezó, ya estaba cancelada o su tutor ya no está suspendido.",
    };
  }

  revalidateModeration();
  revalidatePath("/home");
  revalidatePath("/home/open-sessions");
  return { success: describeCancellation(canceled) };
};

/**
 * Búsqueda de cuentas para el panel. Es una acción, y no un parámetro de la URL,
 * para que los correos buscados no queden en el historial ni en las analíticas.
 */
export const findAccounts = async (
  values: z.infer<typeof AccountSearchSchema>
): Promise<{ accounts: ModeratedAccount[]; hasMore: boolean } | { error: string }> => {
  if (!(await authorize())) return { error: UNAUTHORIZED_ERROR };

  const parsed = AccountSearchSchema.safeParse(values);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Campos inválidos" };
  }

  try {
    return await searchAccounts(parsed.data.query);
  } catch {
    return { error: SYSTEM_ERROR };
  }
};
