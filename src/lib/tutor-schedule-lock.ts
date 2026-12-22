import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/**
 * Ejecuta `run` en una transacción que tiene en exclusiva la agenda del tutor.
 * No "use server" aquí (ver CLAUDE.md).
 *
 * Comprobar que una hora está libre y luego escribir son dos pasos: sin el
 * candado, dos peticiones simultáneas pasan ambas la comprobación. Con él, la
 * segunda espera a que la primera confirme y ya ve su cambio. Eso depende del
 * aislamiento por defecto (READ COMMITTED); no hay que subirlo.
 *
 * - `run` debe usar solo `tx` para consultar y escribir, y no hacer nada lento
 *   (correos, redirecciones): el candado dura hasta que termina la transacción.
 * - Es un candado `xact`, no de sesión: la app se conecta por un pooler en modo
 *   transacción, donde uno de sesión quedaría tomado en una conexión ajena.
 * - `$executeRaw` y no `$queryRaw`: la función devuelve `void`, que Prisma no
 *   sabe deserializar.
 */
export const withTutorScheduleLock = <T>(
  tutorId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> =>
  db.$transaction(async (tx) => {
    const key = `tutor-schedule:${tutorId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    return run(tx);
  });
