import { describe, expect, it } from "vitest";
import { assertLocalDatabase, resolveDevDatabaseUrl } from "../../tests/db/guard.mjs";

const LOCAL = "postgresql://postgres:clave@127.0.0.1:55432/postgres";
const REMOTE = "postgresql://usuario:secreto@ep-falso-123.example.com/db";
const localEnv = {
  POSTGRES_PRISMA_URL: LOCAL,
  POSTGRES_URL_NON_POOLING: LOCAL,
  POSTGRES_URL: LOCAL,
};

describe("barrera de las pruebas con base de datos", () => {
  it("debería aceptar solo conexiones a esta máquina", () => {
    expect(() => assertLocalDatabase(localEnv)).not.toThrow();
    expect(() =>
      assertLocalDatabase({ ...localEnv, POSTGRES_URL: "postgres://u:p@[::1]:5432/db" })
    ).not.toThrow();
  });

  it.each([
    ["una de las tres URL es remota", { POSTGRES_URL_NON_POOLING: REMOTE }, "POSTGRES_URL_NON_POOLING"],
    ["otra variable tiene una URL remota", { DATABASE_URL: REMOTE }, "DATABASE_URL"],
    ["el parámetro host cambia el destino", { POSTGRES_URL: `${LOCAL}?host=ep-falso-123.example.com` }, "POSTGRES_URL"],
    ["el host solo empieza como uno local", { POSTGRES_URL: "postgres://u:p@localhost.example.com/db" }, "POSTGRES_URL"],
    ["PGHOST es remoto", { PGHOST: "ep-falso-123.example.com" }, "PGHOST"],
    ["falta una URL", { POSTGRES_PRISMA_URL: undefined }, "falta POSTGRES_PRISMA_URL"],
    ["una URL no es válida", { POSTGRES_URL: "no es una url" }, "POSTGRES_URL"],
  ])("debería detenerse si %s", (_, change, message) => {
    const check = () => assertLocalDatabase({ ...localEnv, ...change });
    expect(check).toThrow(message);
    // El error nombra la variable, no su contenido.
    expect(check).not.toThrow(/secreto|ep-falso/);
  });
});

describe("base de desarrollo para los usuarios ficticios", () => {
  const dev = "postgresql://u:p@ep-dev-1-pooler.example.com/db";
  const production = { POSTGRES_PRISMA_URL: "postgresql://u:p@ep-prod-1-pooler.example.com/db" };

  it("debería devolver la URL de .env.local si es otro servidor", () => {
    expect(resolveDevDatabaseUrl({ POSTGRES_PRISMA_URL: dev }, production)).toBe(dev);
  });

  it.each([
    ["es el mismo host", { POSTGRES_PRISMA_URL: production.POSTGRES_PRISMA_URL }],
    ["es el mismo host sin pooler", { POSTGRES_URL: "postgresql://u:p@EP-prod-1.example.com/db" }],
    ["solo coincide la URL directa", { POSTGRES_PRISMA_URL: dev, POSTGRES_URL_NON_POOLING: "postgresql://u:p@ep-prod-1.example.com/db" }],
  ])("debería negarse si %s", (_, devEnv) => {
    expect(() => resolveDevDatabaseUrl(devEnv, production)).toThrow("producción");
  });

  it("debería negarse si no puede saber cuál es producción", () => {
    expect(() => resolveDevDatabaseUrl({ POSTGRES_PRISMA_URL: dev }, {})).toThrow("no se puede comprobar");
  });
});
