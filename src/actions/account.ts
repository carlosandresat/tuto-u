"use server";

import * as z from "zod";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth, signOut } from "@/auth";
import { db } from "@/lib/db";
import {
  deleteProfilePicture,
  eraseAccount,
  purgeExpiredContacts,
  type ErasedAccount,
} from "@/lib/account-deletion";
import {
  LOGIN_BLOCKED_MESSAGE,
  getClientIp,
  releaseLoginAttempt,
  reserveLoginAttempt,
} from "@/lib/login-throttle";
import { sessionCancelNotificationEmail } from "@/lib/mail";
import { DeleteAccountSchema } from "@/schemas";

const DELETE_FAILED_ERROR = "No se pudo eliminar tu cuenta. Inténtalo de nuevo.";

/**
 * Elimina la cuenta de la sesión. Pide la contraseña otra vez: una sesión
 * abierta en un equipo ajeno no debe bastar para algo que no se puede deshacer.
 * Por lo mismo, los intentos tienen límite, igual que al iniciar sesión.
 * Si sale bien, cierra la sesión y redirige.
 */
export const deleteAccount = async (
  values: z.infer<typeof DeleteAccountSchema>
): Promise<{ error: string } | undefined> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Debes iniciar sesión para continuar." };
  }
  const currentUserId = session.user.id;

  const validatedFields = DeleteAccountSchema.safeParse(values);
  if (!validatedFields.success) {
    return { error: "Ingresa tu contraseña para confirmar" };
  }

  let erased: ErasedAccount | null;
  try {
    const user = await db.user.findUnique({
      where: { id: currentUserId },
      select: { email: true, password: true },
    });
    if (!user?.email || !user.password) {
      return { error: "La contraseña no es correcta." };
    }

    const ip = getClientIp(await headers());
    if (!(await reserveLoginAttempt("delete", user.email, ip))) {
      return { error: LOGIN_BLOCKED_MESSAGE };
    }
    if (!(await bcrypt.compare(validatedFields.data.password, user.password))) {
      return { error: "La contraseña no es correcta." };
    }
    await releaseLoginAttempt("delete", user.email, ip);

    erased = await eraseAccount(currentUserId);
  } catch (error) {
    console.error("[account] Falló la eliminación de la cuenta", error);
    return { error: DELETE_FAILED_ERROR };
  }

  // La cuenta ya no existe: lo que falle desde aquí se registra y no se muestra.
  if (erased) {
    await deleteProfilePicture(erased.image);
    // Uno por uno: Resend limita los envíos por segundo.
    for (const canceled of erased.canceledSessions) {
      if (!canceled.recipientEmail) continue;
      const mail = await sessionCancelNotificationEmail(
        canceled.recipientEmail,
        canceled.recipientName,
        canceled.sessionDateTime,
        { courseName: canceled.courseName, canceledBy: erased.fullname }
      );
      if (!mail.ok) {
        console.error("[account] No se pudo avisar una cancelación", { error: mail.error });
      }
    }
  }
  try {
    await purgeExpiredContacts();
  } catch (error) {
    console.error("[account] No se pudieron borrar los contactos vencidos", error);
  }

  revalidatePath("/", "layout");
  // Lanza la redirección: va fuera de todo try/catch.
  await signOut({ redirectTo: "/account-deleted" });
};
