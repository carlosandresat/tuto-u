"use server";

import * as z from "zod";
import { after } from "next/server";
import { headers } from "next/headers";
import { ResetSchema } from "@/schemas";
import { db } from "@/lib/db";
import { RESET_REQUESTED_MESSAGE, generatePasswordResetToken } from "@/lib/tokens";
import { sendPasswordResetEmail } from "@/lib/mail";

const PRODUCTION_ORIGIN = "https://tutou.app";

/**
 * Origen del enlace. En producción es fijo: el header `Host` lo manda quien hace
 * la petición, y un enlace a otro dominio le entregaría el token. En desarrollo y
 * en preview el dominio cambia, así que ahí sí se toma de la petición.
 */
const getLinkOrigin = async (): Promise<string> => {
  if (process.env.VERCEL_ENV === "production") return PRODUCTION_ORIGIN;
  const host = (await headers()).get("host");
  return `${host?.includes("localhost") ? "http" : "https"}://${host}`;
};

export const reset = async (values: z.infer<typeof ResetSchema>) => {
  const validatedFields = ResetSchema.safeParse(values);

  if (!validatedFields.success) {
    return { error: "Correo inválido" };
  }

  const { email } = validatedFields.data;

  const domain = await getLinkOrigin();

  // Todo lo que depende de si la cuenta existe (buscarla, emitir el token,
  // llamar a Resend) corre DESPUÉS de responder, con after(). Si se esperara
  // aquí, una cuenta real tardaría lo que tarda Resend y una inexistente
  // respondería al instante. Los fallos se registran y no cambian la respuesta.
  after(async () => {
    try {
      const existingUser = await db.user.findUnique({ where: { email } });
      if (!existingUser) return;

      const issued = await generatePasswordResetToken(email);
      if (!issued.ok) {
        console.warn("[reset] Envío omitido", { reason: issued.reason });
        return;
      }

      const sent = await sendPasswordResetEmail(
        issued.email,
        issued.token,
        existingUser.firstname || "Estudiante",
        domain
      );
      if (!sent.ok) {
        console.error("[reset] No se pudo enviar el correo de recuperación", {
          error: sent.error,
        });
      }
    } catch (error) {
      console.error("[reset] Falló la recuperación de contraseña", error);
    }
  });

  return { success: RESET_REQUESTED_MESSAGE };
};
