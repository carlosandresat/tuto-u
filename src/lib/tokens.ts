import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { normalizeEmail } from "@/lib/email";

/**
 * No "use server" aquí — src/lib/ nunca la lleva (ver CLAUDE.md).
 */

/**
 * La única respuesta de reset() para un correo con formato válido. Es la misma
 * haya o no cuenta, esté o no en espera, y salga o no el correo: cualquier
 * diferencia (en el texto o en el tiempo) dejaría averiguar qué correos están
 * registrados. Vive aquí y no en src/actions/reset.ts porque un archivo
 * "use server" solo puede exportar funciones async.
 */
export const RESET_REQUESTED_MESSAGE =
  "Si el correo está registrado, te enviaremos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada.";

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;
export const PASSWORD_RESET_MAX_SENDS_PER_WINDOW = 5;
export const PASSWORD_RESET_SEND_WINDOW_MS = 60 * 60 * 1000;

export type IssueResetTokenResult =
  | { ok: true; email: string; token: string; expires: Date }
  | { ok: false; reason: "cooldown" | "send_limit" };

/**
 * Emite (o reemplaza) el token de recuperación de un correo, con espera entre
 * envíos y tope por ventana. Mismo patrón que `issueVerificationCode`
 * (src/lib/verification-code.ts): la fila se REESCRIBE con `updateMany`
 * condicional en vez de borrarse y crearse de nuevo. Borrar y crear (lo que
 * hacía antes) reiniciaba los contadores en cada envío, así que no había tope:
 * cualquiera podía llenar de correos la bandeja de otra persona.
 *
 * `email` no es único en la tabla (hay filas viejas de antes de este cambio),
 * así que los updates van por `id`: así nunca escriben el mismo token en dos
 * filas (`token` sí es único). Dos peticiones simultáneas para un correo sin
 * fila pueden crear dos filas; la siguiente reescribe la más reciente y la
 * otra vence sola en una hora.
 */
export const generatePasswordResetToken = async (
  rawEmail: string
): Promise<IssueResetTokenResult> => {
  const email = normalizeEmail(rawEmail);
  const now = new Date();
  const token = randomUUID();
  const expires = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
  const windowStart = new Date(now.getTime() - PASSWORD_RESET_SEND_WINDOW_MS);
  const cooldownCutoff = new Date(now.getTime() - PASSWORD_RESET_COOLDOWN_MS);

  const existing = await db.passwordResetToken.findFirst({
    where: { email },
    orderBy: { lastSentAt: "desc" },
  });

  if (!existing) {
    await db.passwordResetToken.create({
      data: { email, token, expires, lastSentAt: now, sendCount: 1, windowStartedAt: now },
    });
    return { ok: true, email, token, expires };
  }

  // Caso 1: la ventana venció -> se abre una nueva y el contador vuelve a 1.
  const rolledOver = await db.passwordResetToken.updateMany({
    where: {
      id: existing.id,
      lastSentAt: { lte: cooldownCutoff },
      windowStartedAt: { lt: windowStart },
    },
    data: { token, expires, lastSentAt: now, sendCount: 1, windowStartedAt: now },
  });
  if (rolledOver.count === 1) {
    return { ok: true, email, token, expires };
  }

  // Caso 2: la ventana sigue abierta y aún queda cupo.
  const withinWindow = await db.passwordResetToken.updateMany({
    where: {
      id: existing.id,
      lastSentAt: { lte: cooldownCutoff },
      windowStartedAt: { gte: windowStart },
      sendCount: { lt: PASSWORD_RESET_MAX_SENDS_PER_WINDOW },
    },
    data: { token, expires, lastSentAt: now, sendCount: { increment: 1 } },
  });
  if (withinWindow.count === 1) {
    return { ok: true, email, token, expires };
  }

  // Ninguno tocó la fila: está en espera o agotó el cupo. Si otra petición
  // ganó la carrera entre la lectura y los updates, su `lastSentAt` la deja en
  // espera, así que tampoco hay doble envío.
  return {
    ok: false,
    reason: existing.lastSentAt > cooldownCutoff ? "cooldown" : "send_limit",
  };
};
