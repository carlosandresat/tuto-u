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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cancelSession } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";
import { useSessionAction } from "@/components/use-session-action";
import { CANCEL_REASON_MAX_LENGTH } from "@/schemas/cancel-session";

export function CancelDialog({
  sessionId,
  setState,
}: {
  sessionId: number;
  /** Opcional: la lista ya se actualiza sola. */
  setState?: (status: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { isPending, run } = useSessionAction();
  const fieldId = `cancel-${sessionId}-reason`;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    run(() => cancelSession(sessionId, reason), {
      onSuccess: () => {
        setOpen(false);
        setState?.("canceled");
      },
      onError: (error) =>
        toast({
          variant: "destructive",
          title: "La sesión no se canceló",
          description: error,
        }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full md:w-auto" variant="secondary">
          Cancelar
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Cancelar tutoría</DialogTitle>
            <DialogDescription>
              ¿Estás seguro de que deseas cancelar la tutoría? Le avisaremos por correo a
              la otra persona.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor={fieldId}>Motivo (opcional)</Label>
            <Textarea
              id={fieldId}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={CANCEL_REASON_MAX_LENGTH}
              disabled={isPending}
              aria-describedby={`${fieldId}-hint`}
              className="text-base md:text-sm"
            />
            <p id={`${fieldId}-hint`} className="text-sm text-muted-foreground">
              La otra persona verá el motivo. Máx. {CANCEL_REASON_MAX_LENGTH} caracteres.
            </p>
          </div>

          <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <DialogClose asChild>
              <Button type="button" variant="secondary">
                Cerrar
              </Button>
            </DialogClose>
            <Button type="submit" variant="destructive" disabled={isPending}>
              {isPending && <Loader2 className="animate-spin" aria-hidden />}
              Cancelar tutoría
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
