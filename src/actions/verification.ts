"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { VerificationCodeSchema } from "@/schemas";
import { db } from "@/lib/db";
import {
  VERIFICATION_SEND_FAILED_MESSAGE,
  issueFailureMessage,
  issueVerificationCode,
  verifyVerificationCode,
} from "@/lib/verification-code";
import { sendVerificationCodeEmail } from "@/lib/mail";
import {
  clearPendingVerificationEmail,
  getPendingVerificationEmail,
  setPendingVerificationEmail,
} from "@/lib/verification-cookie";

const NO_PENDING_EMAIL_ERROR = "Tu sesión de verificación expiró. Vuelve a iniciar sesión.";

export const verifyEmailCode = async (values: z.infer<typeof VerificationCodeSchema>) => {
  const validatedFields = VerificationCodeSchema.safeParse(values);

  if (!validatedFields.success) {
    return { error: "Código inválido" };
  }

  const email = await getPendingVerificationEmail();
  if (!email) {
    return { error: NO_PENDING_EMAIL_ERROR };
  }

  let result: Awaited<ReturnType<typeof verifyVerificationCode>>;
  try {
    result = await verifyVerificationCode(email, validatedFields.data.code);
  } catch (error) {
    console.error("[verification] Falló la verificación del código", error);
    return { error: "No se pudo verificar el código. Inténtalo de nuevo." };
  }

  switch (result.status) {
    case "no_code":
      return { error: "No hay un código activo. Solicita uno nuevo." };
    case "expired":
      return { error: "El código expiró. Solicita uno nuevo." };
    case "too_many_attempts":
      return { error: "Demasiados intentos fallidos. Solicita un código nuevo." };
    case "invalid":
      return { error: `Código incorrecto. Te quedan ${result.remaining} intentos.` };
    case "ok":
      await clearPendingVerificationEmail();
      revalidatePath("/auth/login");
      return { success: "¡Correo verificado! Ya puedes iniciar sesión." };
  }
};

export const resendVerificationCode = async () => {
  // No recibe ningún argumento -- lee el correo de la cookie firmada con
  // HMAC (src/lib/verification-cookie.ts), que solo el servidor fija tras un
  // bcrypt.compare exitoso en login() o al crear la cuenta en register()
  // (src/actions/login.ts). Una cookie editada a mano no pasa la firma y se
  // trata como ausente. Por eso, a diferencia de reset(), esta acción NO
  // necesita fingir éxito para evitar enumeración: el correo no lo elige
  // quien llama.
  const email = await getPendingVerificationEmail();
  if (!email) {
    return { error: NO_PENDING_EMAIL_ERROR };
  }

  let user: Awaited<ReturnType<typeof db.user.findUnique>>;
  let issued: Awaited<ReturnType<typeof issueVerificationCode>>;
  try {
    user = await db.user.findUnique({ where: { email } });
    if (!user || user.emailVerified) {
      await clearPendingVerificationEmail();
      return { error: "Vuelve a iniciar sesión." };
    }

    issued = await issueVerificationCode(email);
  } catch (error) {
    console.error("[verification] Falló el reenvío del código", error);
    return { error: VERIFICATION_SEND_FAILED_MESSAGE };
  }

  if (!issued.ok) {
    return { error: issueFailureMessage(issued) };
  }

  // Refrescar la cookie junto con el código. Su maxAge (15 min) corre desde que
  // se fijó en login()/register(), NO desde el último reenvío: sin esto, un
  // usuario que reenvía en el minuto 14 recibe un código válido por 15 minutos
  // más, pero la cookie muere en el minuto 15 y al ingresarlo obtiene "sesión
  // expirada" con un código perfectamente vigente en la mano.
  await setPendingVerificationEmail(email);

  const sent = await sendVerificationCodeEmail(email, issued.code, user.firstname || "Estudiante");
  if (!sent.ok) {
    return { error: VERIFICATION_SEND_FAILED_MESSAGE };
  }

  return { success: "Te enviamos un nuevo código." };
};
