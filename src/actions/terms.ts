"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { safeCallbackUrl } from "@/routes";
import { AcceptTermsSchema } from "@/schemas";

/**
 * Registra que la cuenta de la sesión aceptó los Términos y vuelve a la página
 * que pidió. Para cuentas anteriores a la casilla del registro.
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
    // `termsAcceptedAt: null` conserva la fecha de la primera aceptación. Si
    // count es 0 ya estaba aceptado (p. ej. en otra pestaña): se sigue igual.
    await db.user.updateMany({
      where: { id: session.user.id, termsAcceptedAt: null },
      data: { termsAcceptedAt: new Date() },
    });
  } catch (error) {
    console.error("[acceptTerms] No se pudo guardar la aceptación", error);
    return { error: "No se pudo guardar tu aceptación. Inténtalo de nuevo." };
  }

  // Descarta las redirecciones a esta pantalla que el navegador tenga en caché.
  revalidatePath("/", "layout");
  redirect(safeCallbackUrl(callbackUrl));
};
