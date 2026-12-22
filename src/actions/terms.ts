"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/legal";
import { safeCallbackUrl } from "@/routes";
import { AcceptTermsSchema } from "@/schemas";

/**
 * Registra que la cuenta de la sesión aceptó la versión vigente de los Términos
 * y vuelve a la página que pidió.
 */
export const acceptTerms = async (
  values: z.infer<typeof AcceptTermsSchema>,
  callbackUrl?: string
) => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Debes iniciar sesión para continuar." };
  }

  const validatedFields = AcceptTermsSchema.safeParse(values);
  if (!validatedFields.success) {
    return { error: "Debes aceptar los Términos y la Política de Privacidad" };
  }

  try {
    // El filtro conserva la fecha si ya había aceptado esta versión (count 0,
    // p. ej. en otra pestaña): se sigue igual. El null va aparte porque en SQL
    // `<>` no encuentra las filas nulas.
    await db.user.updateMany({
      where: {
        id: session.user.id,
        OR: [{ termsVersion: null }, { termsVersion: { not: TERMS_VERSION } }],
      },
      data: { termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION },
    });
  } catch (error) {
    console.error("[acceptTerms] No se pudo guardar la aceptación", error);
    return { error: "No se pudo guardar tu aceptación. Inténtalo de nuevo." };
  }

  // Descarta las redirecciones a esta pantalla que el navegador tenga en caché.
  revalidatePath("/", "layout");
  redirect(safeCallbackUrl(callbackUrl));
};
