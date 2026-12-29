"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import {
  cancelOpenSession,
  dismissOpenSession,
  joinOpenSession,
  leaveOpenSession,
  type OpenSessionActionResult,
} from "@/actions/open-sessions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { JOIN_DEADLINE_HOURS, MAX_CANCEL_REASON } from "@/lib/open-session-rules";

/** También si la sesión de la persona dejó de valer: al recargar, irá a iniciar sesión. */
const REQUEST_FAILED = "No pudimos completar la acción. Revisa tu conexión y recarga la página.";

/**
 * Confirma una acción y muestra su resultado. La pantalla cambia sola: la acción la
 * revalida. `onSettled` es para quien guarda lo que muestra en su propio estado.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  children,
  confirmLabel,
  destructive = false,
  run,
  onSettled,
  successTitle,
  errorTitle,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  run: () => Promise<OpenSessionActionResult>;
  onSettled?: () => void;
  successTitle: string;
  errorTitle: string;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function confirm() {
    startTransition(async () => {
      // Sin el `catch`, un fallo de red reemplazaría toda la página por la de error.
      const result = await run().catch(() => null);
      if (!result) {
        toast({ variant: "destructive", title: errorTitle, description: REQUEST_FAILED });
        return;
      }
      setOpen(false);
      if ("error" in result) {
        toast({ variant: "destructive", title: errorTitle, description: result.error });
        // Lo que se ve puede estar desactualizado: otra persona tomó el cupo, por ejemplo.
        router.refresh();
      } else {
        toast({ title: successTitle, description: result.success });
      }
      onSettled?.();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter className="gap-2 sm:space-x-0">
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              Volver
            </Button>
          </DialogClose>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
            disabled={isPending}
          >
            {isPending && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function JoinDialog({
  openSessionId,
  courseName,
  tutorName,
  when,
  where,
  price,
}: {
  openSessionId: number;
  courseName: string;
  tutorName: string;
  /** Fecha, lugar y precio, ya formateados. */
  when: string;
  where: string;
  price: string;
}) {
  return (
    <ConfirmDialog
      trigger={<Button className="w-full">Unirme</Button>}
      title={`Unirte a la tutoría de ${courseName}`}
      description={`${when} · ${where}`}
      confirmLabel="Unirme"
      run={() => joinOpenSession(openSessionId)}
      successTitle="Te uniste a la tutoría"
      errorTitle="No te uniste a la tutoría"
    >
      <p className="text-lg font-semibold">{price}</p>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
        <li>Entras al instante: el tutor no tiene que aceptarte.</li>
        <li>
          <strong>{tutorName} verá tu nombre, tu correo y tu WhatsApp</strong>, si lo tienes en tu
          perfil, y tú verás los suyos. Los demás inscritos no ven tus datos.
        </li>
        <li>
          Puedes salir hasta la hora de inicio. Si sales en las últimas {JOIN_DEADLINE_HOURS} horas,
          ya no podrás volver.
        </li>
      </ul>
    </ConfirmDialog>
  );
}

export function LeaveDialog({
  openSessionId,
  courseName,
  tutorName,
}: {
  openSessionId: number;
  courseName: string;
  tutorName: string;
}) {
  return (
    <ConfirmDialog
      trigger={<Button variant="secondary">Salir</Button>}
      title={`¿Salir de la tutoría de ${courseName}?`}
      description={`Tu cupo queda libre para otra persona y dejas de ver el contacto. ${tutorName} verá que saliste.`}
      confirmLabel="Salir de la tutoría"
      destructive
      run={() => leaveOpenSession(openSessionId)}
      successTitle="Saliste de la tutoría"
      errorTitle="No saliste de la tutoría"
    />
  );
}

/** Motivo opcional de una cancelación. */
export function CancelReasonField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Motivo (opcional, lo verán los inscritos)</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={MAX_CANCEL_REASON}
        rows={3}
        className="resize-none text-base md:text-sm"
      />
    </div>
  );
}

/** Lo que pasa al cancelar, según cuántos se unieron. */
export const describeCancelEffect = (attendeeCount: number) =>
  attendeeCount === 0
    ? "Nadie se ha unido todavía. No se puede deshacer."
    : `Avisaremos por correo a ${
        attendeeCount === 1 ? "la persona inscrita" : `las ${attendeeCount} personas inscritas`
      }. No se puede deshacer.`;

export function CancelOpenSessionDialog({
  openSessionId,
  courseName,
  attendeeCount,
}: {
  openSessionId: number;
  courseName: string;
  attendeeCount: number;
}) {
  const [reason, setReason] = useState("");
  return (
    <ConfirmDialog
      trigger={<Button variant="secondary">Cancelar tutoría</Button>}
      title={`¿Cancelar la tutoría de ${courseName}?`}
      description={describeCancelEffect(attendeeCount)}
      confirmLabel="Cancelar tutoría"
      destructive
      run={() => cancelOpenSession(openSessionId, reason)}
      successTitle="Cancelaste la tutoría"
      errorTitle="La tutoría no se canceló"
    >
      {attendeeCount > 0 && <CancelReasonField value={reason} onChange={setReason} />}
    </ConfirmDialog>
  );
}

/** ✕ de una tarjeta de «Materias que sigues». */
export function DismissButton({
  openSessionId,
  courseName,
}: {
  openSessionId: number;
  courseName: string;
}) {
  const [isPending, startTransition] = useTransition();

  function onClick() {
    startTransition(async () => {
      const result = await dismissOpenSession(openSessionId).catch(() => ({
        error: REQUEST_FAILED,
      }));
      if ("error" in result) {
        toast({ variant: "destructive", title: "No se ocultó", description: result.error });
      }
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="-mr-2 shrink-0"
      disabled={isPending}
      onClick={onClick}
      aria-label={`Ocultar esta tutoría de ${courseName}`}
      title="Ocultar"
    >
      <X className="size-4" aria-hidden />
    </Button>
  );
}
