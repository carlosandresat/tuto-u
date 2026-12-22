// Barreras de seguridad de las pruebas con base de datos. Archivo puro y sin
// dependencias: lo usan los scripts de Node, Vitest y `pnpm test`.

const URL_VARS = ["POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING", "POSTGRES_URL"];
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const DATABASE_URL = /^(postgres|postgresql|prisma|prisma\+postgres):/i;

/**
 * Todos los hosts a los que podría conectarse una URL. `pg` también acepta
 * `?host=`, que manda sobre el de la URL, así que cuenta igual.
 * @param {string} value
 * @returns {string[]}
 */
export function databaseHosts(value) {
  const url = new URL(value);
  return [
    url.hostname,
    ...url.searchParams.getAll("host"),
    ...url.searchParams.getAll("hostaddr"),
  ].map((host) => host.toLowerCase());
}

/**
 * Lanza si alguna conexión del entorno no apunta a esta máquina, o si falta una
 * de las tres que usa la app (sin ella, Prisma la tomaría de un archivo .env).
 * El mensaje nombra la variable, nunca su valor.
 * @param {Record<string, string | undefined>} env
 */
export function assertLocalDatabase(env) {
  const problems = [];

  for (const name of URL_VARS) {
    if (!env[name]) problems.push(`falta ${name}`);
  }
  for (const [name, value] of Object.entries(env)) {
    if (!value) continue;
    const isUrl = URL_VARS.includes(name) || DATABASE_URL.test(value.trim());
    const isHost = name === "PGHOST" || name === "PGHOSTADDR";
    if (!isUrl && !isHost) continue;

    let hosts = [value];
    if (isUrl) {
      try {
        hosts = databaseHosts(value);
      } catch {
        problems.push(`${name} no es una URL válida`);
        continue;
      }
    }
    if (!hosts.every((host) => LOOPBACK_HOSTS.has(host))) {
      problems.push(`${name} no apunta a esta máquina`);
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `Pruebas con base de datos detenidas: ${problems.join("; ")}. ` +
        "Usa `pnpm test:db`, que crea su propia base local."
    );
  }
}

/** `ep-x-pooler.region…` y `ep-x.region…` son la misma base de Neon. */
const sameDatabaseKey = (/** @type {string} */ host) => host.replace(/^([^.]+)-pooler\./, "$1.");

const urlsIn = (/** @type {Record<string, string | undefined>} */ env) =>
  Object.values(env).filter(
    /** @returns {value is string} */ (value) => !!value && DATABASE_URL.test(value.trim())
  );

/**
 * URL de la rama de desarrollo (`.env.local`), o un error si no se puede
 * demostrar que es distinta de la base de producción (`.env`).
 * @param {Record<string, string | undefined>} devEnv contenido de .env.local
 * @param {Record<string, string | undefined>} productionEnv contenido de .env
 * @returns {string}
 */
export function resolveDevDatabaseUrl(devEnv, productionEnv) {
  const url = devEnv.POSTGRES_PRISMA_URL || devEnv.POSTGRES_URL;
  if (!url) throw new Error(".env.local no define POSTGRES_PRISMA_URL ni POSTGRES_URL.");

  const productionHosts = new Set(
    urlsIn(productionEnv).flatMap(databaseHosts).map(sameDatabaseKey)
  );
  if (productionHosts.size === 0) {
    throw new Error("No hay ninguna base en .env: no se puede comprobar cuál es producción.");
  }
  const devHosts = [url, ...urlsIn(devEnv)].flatMap(databaseHosts).map(sameDatabaseKey);
  if (devHosts.some((host) => productionHosts.has(host))) {
    throw new Error(".env.local apunta al mismo servidor que .env (producción).");
  }
  return url;
}
