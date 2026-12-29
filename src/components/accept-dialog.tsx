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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptSession } from "@/actions/sessions-data";
import { toast } from "@/components/ui/use-toast";
import { useSessionAction } from "@/components/use-session-action";
import { AcceptInPersonSchema, AcceptOnlineSchema } from "@/schemas";

/** Lo que guarda la solicitud cuando el estudiante deja el lugar en blanco. */
const PLACE_UNSET = "A disposición del tutor";

/**
 * Aceptar una solicitud. El tutor confirma o propone el lugar (presencial) o
 * pega el enlace de la videollamada (online), para que el estudiante lo reciba
 * con la confirmación y no haya que coordinarlo fuera de la app.
 */
export function AcceptDialog({
  sessionId,
  setState,
  online,
  place,
}: {
  sessionId: number;
  /** Opcional: la lista ya se actualiza sola. */
  setState?: (status: string) => void;
  online: boolean;
  /** Lugar que propuso el estudiante. */
  place: string;
}) {
  const studentPlace = !online && place && place !== PLACE_UNSET ? place : "";
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(studentPlace);
  const [error, setError] = useState<string | null>(null);
  const { isPending, run } = useSessionAction();

  const fieldId = `accept-${sessionId}-${online ? "meeting-url" : "place"}`;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const details = online ? { meetingUrl: value } : { place: value };
    const parsed = online
      ? AcceptOnlineSchema.safeParse(details)
      : AcceptInPersonSchema.safeParse(details);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisa el campo.");
      return;
    }
    setError(null);

    run(() => acceptSession(sessionId, parsed.data), {
      onSuccess: () => {
        setOpen(false);
        setState?.("accepted");
      },
      onError: (message) =>
        toast({
          variant: "destructive",
          title: "La sesión no se aceptó",
          description: message,
        }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Aceptar</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Aceptar tutoría</DialogTitle>
            <DialogDescription>
              {online
                ? "Pega el enlace de la videollamada. El estudiante lo recibirá con la confirmación."
                : studentPlace
                ? "El estudiante propuso este lugar. Confírmalo o cámbialo."
                : "El estudiante te pidió que propongas el lugar."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor={fieldId}>{online ? "Enlace de la videollamada" : "Lugar"}</Label>
            <Input
              id={fieldId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              type={online ? "url" : "text"}
              inputMode={online ? "url" : undefined}
              placeholder={
                online ? "https://meet.google.com/…" : "Ej.: biblioteca, segundo piso, sala 3"
              }
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${fieldId}-error` : undefined}
              className="h-11 text-base md:text-sm"
              autoFocus
            />
            {error && (
              <p id={`${fieldId}-error`} className="text-sm font-medium text-destructive">
                {error}
              </p>
            )}
          </div>

          <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <DialogClose asChild>
              <Button type="button" variant="secondary">
                Cerrar
              </Button>
            </DialogClose>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="animate-spin" aria-hidden />}
              Aceptar tutoría
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
