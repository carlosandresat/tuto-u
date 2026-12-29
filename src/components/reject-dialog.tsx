"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { rejectSession } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";
import { useSessionAction } from "@/components/use-session-action";

export function RejectDialog({
  sessionId,
  setState,
}: {
  sessionId: number;
  /** Opcional: la lista ya se actualiza sola. */
  setState?: (status: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { isPending, run } = useSessionAction();

  function reject() {
    run(() => rejectSession(sessionId), {
      onSuccess: () => {
        setOpen(false);
        setState?.("rejected");
      },
      onError: (error) =>
        toast({
          variant: "destructive",
          title: "La sesión no se rechazó",
          description: error,
        }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">Rechazar</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirmar rechazo</DialogTitle>
          <DialogDescription className="text-base text-foreground">
            ¿Estás seguro de que deseas rechazar la tutoría?
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              Cerrar
            </Button>
          </DialogClose>
          <Button variant="destructive" disabled={isPending} onClick={reject}>
            {isPending && <Loader2 className="animate-spin" aria-hidden />}
            Rechazar tutoría
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
