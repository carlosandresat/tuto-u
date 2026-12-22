"use server";

import * as z from "zod";
import { headers } from "next/headers";
import bcrypt from "bcryptjs";
import { NewPasswordSchema } from "@/schemas";
import { getPasswordResetTokenByToken } from "@/data/password-reset-token";
import { db } from "@/lib/db";
import { clearLoginAttempts, getClientIp } from "@/lib/login-throttle";

export const newPassword = async (
  values: z.infer<typeof NewPasswordSchema>,
  token?: string | null
) => {
  if (!token) {
    return { error: "¡Token faltante!" };
  }

  const validatedFields = NewPasswordSchema.safeParse(values);

  if (!validatedFields.success) {
    return { error: "Campos inválidos" };
  }

  const { password } = validatedFields.data;

  const existingToken = await getPasswordResetTokenByToken(token);

  if (!existingToken) {
    return { error: "¡Token inválido!" };
  }

  const hasExpired = new Date(existingToken.expires) < new Date();

  if (hasExpired) {
    return { error: "¡El token ha expirado!" };
  }

  const existingUser = await db.user.findUnique({
    where: { email: existingToken.email },
  });

  if (!existingUser) {
    return { error: "¡El correo no existe!" };
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  // Una sola transacción: la contraseña nueva, la marca que invalida las
  // sesiones abiertas (ver el callback jwt de src/auth.ts) y el borrado del
  // token, que garantiza que el enlace sirva una sola vez.
  await db.$transaction([
    db.user.update({
      where: { id: existingUser.id },
      data: { password: hashedPassword, passwordChangedAt: new Date() },
    }),
    db.passwordResetToken.delete({
      where: { id: existingToken.id },
    }),
  ]);

  await clearLoginAttempts(existingToken.email, getClientIp(await headers()));

  return { success: "¡Contraseña actualizada!" };
};
