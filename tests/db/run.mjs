// `pnpm test:db`: crea un Postgres temporal en esta máquina, aplica las
// migraciones reales, corre las pruebas de tests/db y lo borra todo.
// Los argumentos extra van a Vitest: `pnpm test:db -t "candado"`.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import { assertLocalDatabase } from "./guard.mjs";

// embedded-postgres termina el proceso por su cuenta al recibir una señal y no
// espera a que se borren los datos. Aquí la limpieza la hace el `finally`.
process.removeAllListeners("SIGINT");
process.removeAllListeners("SIGTERM");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RUNS_DIR = path.join(os.tmpdir(), "tuto-u-test-db");
const isWindows = process.platform === "win32";

/** @type {import("node:child_process").ChildProcess | undefined} */
let currentChild;
let interrupted = false;

const killTree = (/** @type {number} */ pid) => {
  try {
    if (isWindows) execFileSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
    else process.kill(pid, "SIGTERM");
  } catch {
    // Ya había terminado.
  }
};

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  if (signal === "SIGBREAK" && !isWindows) continue;
  process.on(signal, () => {
    if (interrupted) return;
    interrupted = true;
    console.error("\n[test:db] Interrumpido: deteniendo Postgres y borrando sus datos…");
    if (currentChild?.pid) killTree(currentChild.pid);
  });
}

const checkInterrupted = () => {
  if (interrupted) throw new Error("interrumpido");
};

const isAlive = (/** @type {number} */ pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

const removeDir = (/** @type {string} */ dir) =>
  // Windows tarda un momento en soltar los archivos de un proceso terminado.
  fs.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });

/** Línea de comandos de un proceso, para no detener nunca uno ajeno. */
const commandLine = (/** @type {number} */ pid) => {
  try {
    return isWindows
      ? execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`,
          ],
          { encoding: "utf8" }
        )
      : execFileSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  } catch {
    return "";
  }
};

/** Limpia lo que dejó una corrida que terminaron a la fuerza. */
async function cleanStaleRuns() {
  for (const name of await fs.readdir(RUNS_DIR).catch(() => [])) {
    const owner = Number(/^run-(\d+)-/.exec(name)?.[1]);
    if (!owner || isAlive(owner)) continue;

    const dir = path.join(RUNS_DIR, name);
    const pidFile = await fs.readFile(path.join(dir, "data", "postmaster.pid"), "utf8").catch(() => "");
    const pid = Number.parseInt(pidFile, 10);
    if (pid && isAlive(pid) && commandLine(pid).includes(name)) killTree(pid);

    try {
      await removeDir(dir);
      console.log("[test:db] Se limpió una corrida anterior que no terminó bien.");
    } catch {
      console.warn(`[test:db] No se pudo borrar ${dir}; se reintentará en la próxima corrida.`);
    }
  }
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = /** @type {net.AddressInfo} */ (server.address());
      server.close(() => resolve(port));
    });
  });

/**
 * Corre un script de Node y devuelve su código de salida.
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} env
 * @param {boolean} quiet muestra la salida solo si falla
 */
async function runNode(args, env, quiet = false) {
  checkInterrupted();
  const child = spawn(process.execPath, args, {
    cwd: ROOT,
    env,
    stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  currentChild = child;
  let output = "";
  child.stdout?.on("data", (chunk) => (output += chunk));
  child.stderr?.on("data", (chunk) => (output += chunk));
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (exitCode) => resolve(exitCode ?? 1));
  });
  currentChild = undefined;
  checkInterrupted();
  if (code !== 0 && quiet) console.error(output);
  return code;
}

async function main() {
  const startedAt = Date.now();
  await cleanStaleRuns();
  checkInterrupted();

  await fs.mkdir(RUNS_DIR, { recursive: true });
  const runDir = await fs.mkdtemp(path.join(RUNS_DIR, `run-${process.pid}-`));
  // Lo temporal de esta corrida (también el de embedded-postgres) se borra con ella.
  for (const name of ["TMPDIR", "TMP", "TEMP"]) process.env[name] = runDir;
  const port = await freePort();
  const password = randomBytes(16).toString("hex");
  const url = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;

  /** @type {NodeJS.ProcessEnv} */
  const env = {
    ...process.env,
    // Las tres: prisma.config.ts lee .env.local y .env, pero no pisa lo definido.
    POSTGRES_PRISMA_URL: url,
    POSTGRES_URL_NON_POOLING: url,
    POSTGRES_URL: url,
    CHECKPOINT_DISABLE: "1",
  };

  const log = [];
  const postgres = new EmbeddedPostgres({
    databaseDir: path.join(runDir, "data"),
    port,
    user: "postgres",
    password,
    // Sustituye al postinstall del paquete en Linux y macOS (ver allowBuilds).
    autoRehydrateSymlinks: true,
    // El mismo orden de texto en cualquier sistema operativo.
    initdbFlags: [
      "--encoding=UTF8",
      "--locale=C",
      "--locale-provider=builtin",
      "--builtin-locale=C.UTF-8",
      "--no-sync",
    ],
    // Solo esta máquina, poca memoria y sin esperar al disco: es desechable.
    postgresFlags: [
      "-c", "listen_addresses=127.0.0.1",
      "-c", "unix_socket_directories=",
      "-c", "shared_buffers=32MB",
      "-c", "max_connections=30",
      "-c", "fsync=off",
      "-c", "synchronous_commit=off",
      "-c", "full_page_writes=off",
    ],
    onLog: (message) => log.push(String(message)),
    onError: (error) => log.push(String(error)),
  });

  try {
    assertLocalDatabase(env);

    try {
      await postgres.initialise();
      checkInterrupted();
      await postgres.start();
    } catch (error) {
      if (!interrupted) console.error(log.join("").slice(-4000));
      throw error ?? new Error("Postgres no arrancó.");
    }

    const migrated = await runNode(
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      env,
      true
    );
    if (migrated !== 0) throw new Error("Fallaron las migraciones.");
    console.log(`[test:db] Postgres local listo en ${((Date.now() - startedAt) / 1000).toFixed(1)} s.`);

    return await runNode(
      ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.db.config.ts", ...process.argv.slice(2)],
      env
    );
  } finally {
    const server = postgres.process;
    // Con Ctrl+C, Postgres también recibe la señal y puede haber terminado ya:
    // en ese caso `stop()` esperaría para siempre.
    if (server && server.exitCode === null && server.signalCode === null) await postgres.stop();
    postgres.process = undefined;
    await removeDir(runDir);
  }
}

// `exitCode` y no `process.exit()`: deja terminar la limpieza de embedded-postgres.
try {
  process.exitCode = await main();
} catch (error) {
  if (!interrupted) console.error(`[test:db] ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
if (interrupted) process.exitCode = 130;
