"use server";

import * as z from "zod";
import { after } from "next/server";
import { headers } from "next/headers";
import { ResetSchema } from "@/schemas";
import { db } from "@/lib/db";
import { RESET_REQUESTED_MESSAGE, generatePasswordResetToken } from "@/lib/tokens";
import { sendPasswordResetEmail } from "@/lib/mail";

export const reset = async (values: z.infer<typeof ResetSchema>) => {
  const validatedFields = ResetSchema.safeParse(values);

  if (!validatedFields.success) {
    return { error: "Correo inválido" };
  }

  const { email } = validatedFields.data;

  const headersList = await headers();
  const host = headersList.get("host");
  const protocol = host?.includes("localhost") ? "http" : "https";
  const domain = `${protocol}://${host}`;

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
