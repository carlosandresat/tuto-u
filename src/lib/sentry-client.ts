import {
  captureException,
  dedupeIntegration,
  eventFiltersIntegration,
  globalHandlersIntegration,
  init,
  linkedErrorsIntegration,
} from "@sentry/browser";
import { SENTRY_OPTIONS } from "@/lib/sentry-privacy";

/**
 * Sentry en el navegador. Se inicia al importarse. Impórtalo siempre con
 * `import()` y solo si hay DSN: así nadie descarga el SDK mientras está apagado.
 *
 * Usa `@sentry/browser` porque la parte de navegador de `@sentry/nextjs` incluye
 * trazas y grabación, que aquí no se usan, y pesa más del doble. Las dos
 * dependencias deben tener la misma versión.
 */
init({
  ...SENTRY_OPTIONS,
  integrations: [
    eventFiltersIntegration(),
    globalHandlersIntegration(),
    linkedErrorsIntegration(),
    dedupeIntegration(),
  ],
});

export { captureException };
