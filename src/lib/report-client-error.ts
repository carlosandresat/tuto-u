/**
 * Avisa a Sentry de un error que atrapó una pantalla de error (`error.tsx`,
 * `global-error.tsx`). Sin DSN no hace nada.
 */
export function reportClientError(error: Error) {
  // `typeof window` deja el SDK del navegador fuera del código del servidor.
  if (typeof window === "undefined" || !process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  import("@/lib/sentry-client")
    .then(({ captureException }) => captureException(error))
    .catch(() => {});
}
