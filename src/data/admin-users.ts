import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import {
  MODERATED_ACCOUNT_SELECT,
  toModeratedAccount,
  type ModeratedAccount,
} from "@/lib/moderated-account";

export const ACCOUNT_SEARCH_LIMIT = 20;

const DIACRITICS = /[\u0300-\u036f]/g;

/**
 * Cuentas cuyo nombre, apellido o correo contienen todas las palabras buscadas.
 * El correo se compara sin tildes: así "Perez" y "Pérez" encuentran lo mismo.
 */
export const searchAccounts = async (
  query: string
): Promise<{ accounts: ModeratedAccount[]; hasMore: boolean }> => {
  const { userId: adminId } = await requireAdmin();

  try {
    const rows = await db.user.findMany({
      where: {
        deletedAt: null,
        AND: query
          .trim()
          .split(/\s+/)
          .map((word) => ({
            OR: [
              { firstname: { contains: word, mode: "insensitive" as const } },
              { lastname: { contains: word, mode: "insensitive" as const } },
              {
                email: {
                  contains: word.normalize("NFD").replace(DIACRITICS, ""),
                  mode: "insensitive" as const,
                },
              },
            ],
          })),
      },
      orderBy: [{ firstname: "asc" }, { lastname: "asc" }, { id: "asc" }],
      take: ACCOUNT_SEARCH_LIMIT + 1,
      select: MODERATED_ACCOUNT_SELECT,
    });

    return {
      accounts: rows
        .slice(0, ACCOUNT_SEARCH_LIMIT)
        .map((account) => toModeratedAccount(account, adminId)),
      hasMore: rows.length > ACCOUNT_SEARCH_LIMIT,
    };
  } catch (error) {
    console.error("Failed to search accounts:", error);
    throw new Error("Unable to search accounts.");
  }
};

/** Cuentas con una suspensión vigente, la más reciente primero. */
export const getSuspendedAccounts = async (): Promise<ModeratedAccount[]> => {
  const { userId: adminId } = await requireAdmin();

  try {
    const rows = await db.user.findMany({
      where: {
        deletedAt: null,
        suspendedAt: { not: null },
        OR: [{ suspendedUntil: null }, { suspendedUntil: { gt: new Date() } }],
      },
      orderBy: { suspendedAt: "desc" },
      select: MODERATED_ACCOUNT_SELECT,
    });
    return rows.map((account) => toModeratedAccount(account, adminId));
  } catch (error) {
    console.error("Failed to fetch suspended accounts:", error);
    throw new Error("Unable to fetch suspended accounts.");
  }
};
