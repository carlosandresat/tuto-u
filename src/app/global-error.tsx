"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";
import "./globals.css";

/**
 * Último recurso: se usa cuando falla el layout raíz, y lo reemplaza entero. Por
 * eso trae su propio <html>, y no usa el tema ni componentes que podrían ser la
 * causa. El enlace es un <a> para recargar la aplicación completa.
 */
export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
    reportClientError(error);
  }, [error]);

  return (
    <html lang="es">
      <body className="bg-background text-foreground antialiased">
        <title>Algo salió mal · Tuto-U</title>
        <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
          <h1 className="text-3xl font-semibold tracking-tight">Algo salió mal</h1>
          <p className="max-w-md text-muted-foreground">
            Tuto-U no pudo cargar. Inténtalo de nuevo; si sigue fallando, vuelve en unos minutos.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => unstable_retry()}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Reintentar
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="rounded-md border px-4 py-2 text-sm font-medium">
              Volver al inicio
            </a>
          </div>
          {error.digest && (
            <p className="text-xs text-muted-foreground">Código del error: {error.digest}</p>
          )}
        </main>
      </body>
    </html>
  );
}
