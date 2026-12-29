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
  /** Tutorías abiertas por empezar que publicó, solo si está suspendida: no puede cancelarlas. */
  openSessions: { id: number; courseName: string; startsAt: Date; attendeeCount: number }[];
  /** Por qué no se puede suspender; null si se puede. */
  suspensionBlocker: string | null;
};

export const moderatedAccountSelect = (now: Date = new Date()) =>
  ({
    id: true,
    firstname: true,
    lastname: true,
    email: true,
    deletedAt: true,
    suspendedAt: true,
    suspendedUntil: true,
    suspensionReason: true,
    openSessions: {
      where: { status: "published", startsAt: { gt: now } },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        startsAt: true,
        course: { select: { name: true } },
        _count: { select: { participants: { where: { status: "joined" } } } },
      },
    },
  }) satisfies Prisma.UserSelect;

type AccountRow = Prisma.UserGetPayload<{ select: ReturnType<typeof moderatedAccountSelect> }>;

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
  openSessions: isSuspended(account)
    ? account.openSessions.map(({ id, course, startsAt, _count }) => ({
        id,
        courseName: course.name,
        startsAt,
        attendeeCount: _count.participants,
      }))
    : [],
  suspensionBlocker: getSuspensionBlocker(account, adminId),
});
