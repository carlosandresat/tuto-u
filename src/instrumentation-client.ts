/** Sin DSN, el navegador no descarga el SDK de Sentry. Si falla la carga, la app sigue igual. */
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  import("@/lib/sentry-client").catch(() => {});
}

export {};
