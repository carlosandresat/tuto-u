// Crea o borra los usuarios ficticios en la rama de desarrollo de Neon, para
// probar en el navegador:
//   pnpm test:users create --neon-dev
//   pnpm test:users remove --neon-dev
// `create` toma la contraseña de FICTIONAL_USERS_PASSWORD.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dotenv from "dotenv";
import { databaseHosts, resolveDevDatabaseUrl } from "./guard.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const USAGE = "Uso: pnpm test:users <create|remove> --neon-dev";

/** Lee un archivo sin pasarlo a `process.env`. */
const readEnv = (/** @type {string} */ file) => {
  if (!fs.existsSync(file)) throw new Error(`Falta ${path.basename(file)}.`);
  return dotenv.parse(fs.readFileSync(file));
};

/** Los errores de conexión pueden traer el host o las credenciales. */
const redact = (/** @type {string} */ message, /** @type {string} */ url) => {
  const { username, password, pathname } = new URL(url);
  return [url, ...databaseHosts(url), decodeURIComponent(password), password, username, pathname.slice(1)]
    .filter((secret) => secret.length > 3)
    .reduce((text, secret) => text.replaceAll(secret, "***"), message);
};

/**
 * @param {object} options
 * @param {string[]} options.args
 * @param {string | undefined} options.password
 * @param {string} [options.envDir] carpeta de .env.local y .env; solo cambia en las pruebas
 */
export async function runCli({ args, password, envDir = ROOT }) {
  const [command, flag, ...rest] = args;
  if (!["create", "remove"].includes(command) || flag !== "--neon-dev" || rest.length > 0) {
    throw new Error(USAGE);
  }
  // Los límites de la app para una contraseña (src/schemas/index.ts).
  if (command === "create" && (!password || password.length < 8 || password.length > 16)) {
    throw new Error("Define FICTIONAL_USERS_PASSWORD con una contraseña de 8 a 16 caracteres.");
  }

  const url = resolveDevDatabaseUrl(
    readEnv(path.join(envDir, ".env.local")),
    readEnv(path.join(envDir, ".env"))
  );
  // src/lib/db.ts lee estas variables al importarse, más abajo.
  process.env.POSTGRES_PRISMA_URL = url;
  process.env.POSTGRES_URL = url;

  // El registro es TypeScript y usa el alias `@/`: Vite, que ya viene con Vitest,
  // lo carga sin añadir otra dependencia.
  const [{ createViteServer }, { default: tsconfigPaths }] = await Promise.all([
    import("vitest/node"),
    import("vite-tsconfig-paths"),
  ]);
  const vite = await createViteServer({
    root: ROOT,
    configFile: false,
    envFile: false,
    logLevel: "error",
    appType: "custom",
    plugins: [tsconfigPaths()],
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  try {
    const registry = await vite.ssrLoadModule("/tests/db/fictional-users.ts");
    if (command === "create") {
      await registry.createFictionalUsers({ password });
      const { admin, ...others } = registry.FICTIONAL_USERS;
      console.log("Usuarios ficticios listos en la rama de desarrollo:");
      for (const user of [...Object.values(others), admin]) console.log(`  ${user.email}`);
      console.log(`Para entrar a /admin, incluye ${admin.email} en ADMIN_EMAILS al correr \`pnpm dev\`.`);
    } else {
      await registry.removeFictionalUsers();
      console.log("Usuarios ficticios borrados de la rama de desarrollo.");
    }
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : String(error), url));
  } finally {
    await vite.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await runCli({ args: process.argv.slice(2), password: process.env.FICTIONAL_USERS_PASSWORD });
    // El pool de src/lib/db.ts mantiene vivo el proceso unos segundos.
    process.exit(0);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
