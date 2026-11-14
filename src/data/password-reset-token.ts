import { db } from "@/lib/db";
import { normalizeEmail } from "@/lib/email";

export const getPasswordResetTokenByToken = async (token: string) => {
  try {
    const passwordResetToken = await db.passwordResetToken.findUnique({
      where: { token }
    });
    return passwordResetToken;
  } catch {
    return null;
  }
};

export const getPasswordResetTokenByEmail = async (email: string) => {
  try {
    const passwordResetToken = await db.passwordResetToken.findFirst({
      where: { email: normalizeEmail(email) }
    });
    return passwordResetToken;
  } catch {
    return null;
  }
};
