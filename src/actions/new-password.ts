"use server";

import * as z from "zod";
import { headers } from "next/headers";
import bcrypt from "bcryptjs";
import { Prisma } from "@/generated/prisma/client";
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

  let email: string;
  try {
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
    // sesiones abiertas (ver el callback jwt de src/auth.config.ts) y el borrado del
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

    email = existingToken.email;
  } catch (error) {
    // P2025: el token ya no existe. Otro envío del mismo enlace lo gastó entre
    // la lectura y el borrado, y esta transacción se deshizo entera.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return { error: "¡Token inválido!" };
    }
    console.error("[new-password] No se pudo cambiar la contraseña", error);
    return { error: "No se pudo cambiar la contraseña. Inténtalo de nuevo." };
  }

  // La contraseña ya cambió: si esto falla, se registra y se confirma igual.
  try {
    await clearLoginAttempts(email, getClientIp(await headers()));
  } catch (error) {
    console.error("[new-password] No se pudieron reiniciar los intentos de inicio de sesión", error);
  }

  return { success: "¡Contraseña actualizada!" };
};
