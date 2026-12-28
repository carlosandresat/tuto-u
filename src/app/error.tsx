"use client";

import Link from "next/link";
import { useEffect } from "react";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/report-client-error";

/**
 * Pantalla para un error inesperado en cualquier página. No muestra
 * `error.message`: podría traer detalles internos. El código (`digest`) permite
 * encontrar el error en los registros del servidor.
 */
export default function ErrorPage({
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
    <PageContainer size="default" className="min-h-screen justify-center gap-6 text-center">
      <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight">Algo salió mal</h1>
      <p className="text-muted-foreground max-w-md">
        No pudimos mostrar esta página. Inténtalo de nuevo; si sigue fallando, vuelve en unos
        minutos.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button onClick={() => unstable_retry()}>Reintentar</Button>
        <Button asChild variant="outline">
          <Link href="/">Volver al inicio</Link>
        </Button>
      </div>
      {error.digest && (
        <p className="text-xs text-muted-foreground">Código del error: {error.digest}</p>
      )}
    </PageContainer>
  );
}
