import { db } from "@/lib/db";

/**
 * Fila del enlace de recuperación, o null si no existe. Si la base falla, lanza:
 * quien llama lo registra y no lo confunde con un token inválido.
 */
export const getPasswordResetTokenByToken = (token: string) =>
  db.passwordResetToken.findUnique({ where: { token } });
