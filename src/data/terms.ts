import { auth } from "@/auth";
import { db } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/legal";

/** `outdated`: aceptó una versión anterior de los Términos. */
export type TermsStatus = "accepted" | "outdated" | "pending";

/** Si la cuenta de la sesión aceptó la versión vigente de los Términos. */
export const getTermsStatus = async (): Promise<TermsStatus> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { termsVersion: true },
  });
  if (!user?.termsVersion) return "pending";
  return user.termsVersion === TERMS_VERSION ? "accepted" : "outdated";
};
