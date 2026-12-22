import { auth } from "@/auth";
import { db } from "@/lib/db";

/** Si la cuenta de la sesión ya aceptó los Términos y la Política de Privacidad. */
export const hasAcceptedTerms = async (): Promise<boolean> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { termsAcceptedAt: true },
  });
  return Boolean(user?.termsAcceptedAt);
};
