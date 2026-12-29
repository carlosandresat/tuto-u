import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loaded = vi.hoisted(() => ({ server: 0, client: 0 }));
const captureException = vi.hoisted(() => vi.fn());
const captureRequestError = vi.hoisted(() => vi.fn());

vi.mock("@/lib/sentry-server", () => {
  loaded.server++;
  return { captureRequestError };
});
vi.mock("@/lib/sentry-client", () => {
  loaded.client++;
  return { captureException };
});

const DSN = "https://clave@sentry.invalid/1";
const REQUEST = { path: "/", method: "GET", headers: {} };
const CONTEXT = {
  routerKind: "App Router",
  routePath: "/",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  loaded.server = 0;
  loaded.client = 0;
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubGlobal("window", {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function failEverywhere() {
  const { register, onRequestError } = await import("@/instrumentation");
  const { reportClientError } = await import("@/lib/report-client-error");
  await register();
  await onRequestError(new Error("servidor"), REQUEST, CONTEXT);
  await import("@/instrumentation-client");
  reportClientError(new Error("navegador"));
  await vi.dynamicImportSettled();
}

describe("Sentry sin DSN", () => {
  it.each([undefined, ""])("no debería cargar el SDK ni enviar nada (%j)", async (dsn) => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", dsn);
    await failEverywhere();
    expect(loaded).toEqual({ server: 0, client: 0 });
    expect(captureRequestError).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });
});

describe("Sentry con DSN", () => {
  it("debería avisar de los errores del servidor y del navegador", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    await failEverywhere();
    expect(captureRequestError).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledTimes(1);
  });
});
