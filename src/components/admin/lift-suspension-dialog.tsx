"use client";

import { useState, useTransition } from "react";
import { liftSuspension } from "@/actions/suspensions";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";

export function LiftSuspensionDialog({
  userId,
  name,
  onChange,
}: {
  userId: string;
  name: string;
  onChange?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setError(undefined);
  };

  const onConfirm = () => {
    setError(undefined);
    startTransition(async () => {
      const response = await liftSuspension({ userId }).catch(() => ({
        error: "No pudimos conectar con el servidor. Inténtalo de nuevo.",
      }));
      if ("error" in response) {
        setError(response.error);
        return;
      }
      onOpenChange(false);
      toast({ title: response.success });
      onChange?.();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Levantar la suspensión de ${name}`}>
          Levantar suspensión
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Levantar la suspensión de {name}</DialogTitle>
          <DialogDescription>
            Podrá iniciar sesión de inmediato y volverá a aparecer en la plataforma. El motivo
            guardado se borra.
          </DialogDescription>
        </DialogHeader>
        <FormError message={error} />
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
            Volver
          </Button>
          <Button disabled={isPending} onClick={onConfirm}>
            Levantar suspensión
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
