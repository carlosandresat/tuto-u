import { vi } from "vitest";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { assertLocalDatabase } from "./guard.mjs";
import { createFictionalUsers } from "./fictional-users";

/**
 * Deja la base como recién migrada, más los usuarios ficticios. Llámala en
 * `beforeEach`. `universities` se conserva: su fila la inserta una migración.
 */
export async function resetDatabase() {
  assertLocalDatabase(process.env);
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT quote_ident(tablename) AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'universities')`;
  await db.$executeRawUnsafe(
    `TRUNCATE ${tables.map((table) => table.name).join(", ")} RESTART IDENTITY CASCADE`
  );
  await createFictionalUsers();
}

/** Las siguientes llamadas a `auth()` devuelven la sesión de este usuario. */
export function signInAs(user: { id: string }) {
  vi.mocked(auth).mockResolvedValue({ user: { id: user.id } } as any);
}

/** Dentro de 3 días, a una hora de Ecuador en la que los tutores ficticios atienden. */
export function bookableStart(ecuadorHour = 10): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3, ecuadorHour + 5)
  );
}
