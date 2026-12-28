import type { Instrumentation } from "next";

// Sin NEXT_PUBLIC_SENTRY_DSN, Sentry no se carga ni envía nada. La condición va
// escrita en cada función: así el compilador la resuelve y deja el SDK fuera del
// código para el entorno edge.

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PUBLIC_SENTRY_DSN) {
    await import("@/lib/sentry-server");
  }
}

/** Next.js no llama aquí por `redirect()` ni `notFound()`. */
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PUBLIC_SENTRY_DSN) {
    const { captureRequestError } = await import("@/lib/sentry-server");
    captureRequestError(...args);
  }
};
