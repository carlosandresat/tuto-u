import type { Prisma } from "@/generated/prisma/client";
import { isSuspended } from "@/lib/account-status";
import { getAdminEmailSet } from "@/lib/admin";
import { normalizeEmail } from "@/lib/email";

/** Una cuenta tal como la ve un admin que puede suspenderla. */
export type ModeratedAccount = {
  id: string;
  name: string;
  email: string | null;
  /** Suspensión vigente; null si no hay o ya venció. */
  suspension: { since: Date; until: Date | null; reason: string | null } | null;
  /** Por qué no se puede suspender; null si se puede. */
  suspensionBlocker: string | null;
};

export const MODERATED_ACCOUNT_SELECT = {
  id: true,
  firstname: true,
  lastname: true,
  email: true,
  deletedAt: true,
  suspendedAt: true,
  suspendedUntil: true,
  suspensionReason: true,
} satisfies Prisma.UserSelect;

type AccountRow = Prisma.UserGetPayload<{ select: typeof MODERATED_ACCOUNT_SELECT }>;

/** Única definición de a quién no puede suspender un admin. */
export const getSuspensionBlocker = (
  account: Pick<AccountRow, "id" | "email" | "deletedAt">,
  adminId: string
): string | null => {
  if (account.deletedAt) return "Esta cuenta fue eliminada.";
  if (account.id === adminId) return "No puedes suspender tu propia cuenta.";
  if (account.email && getAdminEmailSet().has(normalizeEmail(account.email))) {
    return "No puedes suspender a otro admin.";
  }
  return null;
};

export const toModeratedAccount = (account: AccountRow, adminId: string): ModeratedAccount => ({
  id: account.id,
  name: `${account.firstname ?? ""} ${account.lastname ?? ""}`.trim(),
  email: account.email,
  suspension:
    account.suspendedAt && isSuspended(account)
      ? {
          since: account.suspendedAt,
          until: account.suspendedUntil,
          reason: account.suspensionReason,
        }
      : null,
  suspensionBlocker: getSuspensionBlocker(account, adminId),
});
