import { expect, vi } from "vitest";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { withTutorScheduleLock } from "@/lib/tutor-schedule-lock";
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

/** Toma el candado de un tutor en otra conexión y lo mantiene hasta `release`. */
export async function holdTutorLock(tutorId: string, onRelease = () => {}) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld = () => {};
  const held = new Promise<void>((resolve) => (markHeld = resolve));

  const done = withTutorScheduleLock(tutorId, async () => {
    markHeld();
    await released;
    onRelease();
  });
  await Promise.race([held, done]);
  return { release, done };
}

/** Espera a que Postgres informe de que `count` conexiones aguardan un candado. */
export const waitForWaiters = (count: number) =>
  vi.waitFor(
    async () => {
      const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted`;
      expect(waiting, "conexiones esperando el candado").toBe(count);
    },
    { timeout: 4_000, interval: 25 }
  );

/**
 * Corre las llamadas a la vez y las suelta juntas cuando todas llegaron al
 * candado del tutor. Así el cruce ocurre siempre, no según la suerte, y una
 * acción que dejara de usar el candado falla en todas las rondas.
 */
export async function runTogether<T>(tutorId: string, calls: (() => Promise<T>)[]): Promise<T[]> {
  const lock = await holdTutorLock(tutorId);
  const results = Promise.all(calls.map((call) => call()));
  try {
    await waitForWaiters(calls.length);
  } finally {
    lock.release();
    await Promise.allSettled([lock.done, results]);
  }
  return results;
}
