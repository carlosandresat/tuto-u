"use client";

import { useTransition } from "react";
import type { SessionActionResult } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";

const CONNECTION_ERROR = "No pudimos conectar con el servidor. Inténtalo de nuevo.";

/**
 * Ejecuta una acción sobre una sesión desde un diálogo. No hace falta refrescar la
 * página: la acción llama a `revalidatePath`, y su respuesta trae la lista nueva.
 *
 * `onSuccess` corre en la misma transición que esa lista: el diálogo sigue abierto y
 * en espera hasta que la tarjeta cambia, y ambos se ven a la vez. El aviso no vive en
 * el diálogo, así que se ve aunque la tarjeta desaparezca de la lista.
 */
export function useSessionAction() {
  const [isPending, startTransition] = useTransition();

  const run = (
    action: () => Promise<SessionActionResult>,
    { onSuccess, onError }: { onSuccess: () => void; onError: (error: string) => void }
  ) =>
    startTransition(async () => {
      const res = await action().catch(() => ({ error: CONNECTION_ERROR }));
      if ("error" in res) {
        // React solo agrupa en la transición lo que ocurre antes del `await`.
        startTransition(() => onError(res.error));
        return;
      }
      toast({ title: res.success });
      startTransition(onSuccess);
    });

  return { isPending, run };
}
