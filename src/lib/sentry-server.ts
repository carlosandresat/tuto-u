import * as Sentry from "@sentry/nextjs";
import { SENTRY_OPTIONS } from "@/lib/sentry-privacy";

/**
 * Sentry en el servidor. Se inicia al importarse: solo lo importa
 * `src/instrumentation.ts`, y solo si hay DSN.
 */
Sentry.init({
  ...SENTRY_OPTIONS,
  enableOpenTelemetrySetup: false,
  integrations: [Sentry.linkedErrorsIntegration(), Sentry.dedupeIntegration()],
});

export const captureRequestError = Sentry.captureRequestError;
