"use client";

import { useId, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { rateOpenSession, reportOpenSession } from "@/actions/open-session-feedback";
import type { OpenSessionActionResult } from "@/actions/open-sessions";
import { FormError } from "@/components/form-error";
import { FeedbackStatus } from "@/components/open-sessions/feedback-status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import type { AttendeeFeedback } from "@/lib/feedback-rules";

const MAX_COMMENT = 80;
const MAX_DESCRIPTION = 120;

const DIALOG_CLASS = "max-h-dvh overflow-y-auto sm:max-h-[80dvh] sm:max-w-md";

/**
 * Envía un formulario. El aviso de éxito no vive en el diálogo: se ve aunque la fila
 * desaparezca de la lista al actualizarse la página.
 */
function useSubmit(onDone: () => void) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  const submit = (action: () => Promise<OpenSessionActionResult>) => {
    setError(undefined);
    startTransition(async () => {
      const result = await action().catch(() => ({
        error: "No pudimos conectar con el servidor. Inténtalo de nuevo.",
      }));
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: result.success });
      // React solo agrupa en la transición lo que ocurre antes del `await`: así el
      // diálogo cambia junto con la lista nueva.
      startTransition(onDone);
    });
  };

  return { isPending, error, submit };
}

function SubmitButton({
  isPending,
  disabled = false,
  destructive = false,
  children,
}: {
  isPending: boolean;
  disabled?: boolean;
  destructive?: boolean;
  children: string;
}) {
  return (
    <Button
      type="submit"
      variant={destructive ? "destructive" : "default"}
      disabled={isPending || disabled}
      className="w-full sm:w-auto sm:self-start"
    >
      {isPending && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}

function RateForm({ participantId, onDone }: { participantId: number; onDone: () => void }) {
  // Sin nota hasta que la persona mueve el control: un 0 por descuido sería injusto.
  const [rate, setRate] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const { isPending, error, submit } = useSubmit(onDone);
  const id = useId();

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (rate !== null) submit(() => rateOpenSession(participantId, rate, comment));
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-rate`}>Calificación, de 0 a 5</Label>
        <input
          id={`${id}-rate`}
          type="range"
          min={0}
          max={5}
          step={0.5}
          value={rate ?? 0}
          onChange={(event) => setRate(Number(event.target.value))}
          disabled={isPending}
          autoFocus
          aria-valuetext={rate === null ? "Sin elegir" : `${rate} de 5`}
          className="h-10 w-full cursor-pointer accent-primary"
        />
        <p className="text-sm text-muted-foreground" aria-hidden>
          {rate === null ? "Mueve el control para elegir la nota." : `${rate} de 5`}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-comment`}>Comentario (opcional)</Label>
        <Textarea
          id={`${id}-comment`}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={MAX_COMMENT}
          rows={2}
          disabled={isPending}
          aria-describedby={`${id}-comment-help`}
          className="resize-none text-base md:text-sm"
        />
        <p id={`${id}-comment-help`} className="text-sm text-muted-foreground">
          Máx. {MAX_COMMENT} caracteres. No se publica.
        </p>
      </div>
      <FormError message={error} />
      <SubmitButton isPending={isPending} disabled={rate === null}>
        Calificar
      </SubmitButton>
    </form>
  );
}

function ReportForm({ participantId, onDone }: { participantId: number; onDone: () => void }) {
  const [description, setDescription] = useState("");
  const { isPending, error, submit } = useSubmit(onDone);
  const id = useId();

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        submit(() => reportOpenSession(participantId, description));
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>¿Qué pasó?</Label>
        <Textarea
          id={id}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={MAX_DESCRIPTION}
          rows={3}
          disabled={isPending}
          autoFocus
          placeholder="No se presentó, no pagó, trato inapropiado, acoso…"
          aria-describedby={`${id}-help`}
          className="resize-none text-base md:text-sm"
        />
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          Máx. {MAX_DESCRIPTION} caracteres. Lo leerá el equipo de Tuto-U. Después de reportar ya
          no podrás calificar.
        </p>
      </div>
      <FormError message={error} />
      <SubmitButton isPending={isPending} destructive>
        Reportar
      </SubmitButton>
    </form>
  );
}

/** Botón «Calificar» de un inscrito. */
export function RateTutorDialog({
  participantId,
  tutorName,
}: {
  participantId: number;
  tutorName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Calificar</Button>
      </DialogTrigger>
      <DialogContent className={DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug">Califica la tutoría</DialogTitle>
          <DialogDescription>¿Cómo te fue con {tutorName}?</DialogDescription>
        </DialogHeader>
        <RateForm participantId={participantId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Botón «Reportar» de un inscrito. */
export function ReportTutorDialog({
  participantId,
  tutorName,
}: {
  participantId: number;
  tutorName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">Reportar</Button>
      </DialogTrigger>
      <DialogContent className={DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug">Reportar tutoría</DialogTitle>
          <DialogDescription>
            Lamentamos que algo saliera mal con {tutorName}. Cuéntanos qué pasó.
          </DialogDescription>
        </DialogHeader>
        <ReportForm participantId={participantId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Inscritos de una tutoría, para que el tutor califique o reporte a cada uno. Es un
 * solo diálogo: la lista deja su lugar al formulario de la persona elegida.
 */
export function AttendeesFeedbackDialog({
  courseName,
  attendees,
}: {
  courseName: string;
  attendees: AttendeeFeedback[];
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ kind: "rate" | "report"; attendee: AttendeeFeedback }>();
  const backToList = () => setForm(undefined);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) backToList();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Calificar o reportar</Button>
      </DialogTrigger>
      <DialogContent className={DIALOG_CLASS}>
        {form ? (
          <>
            <DialogHeader>
              <DialogTitle className="pr-6 leading-snug">
                {form.kind === "rate" ? "Calificar" : "Reportar"} a {form.attendee.name}
              </DialogTitle>
              <DialogDescription>Tutoría de {courseName}</DialogDescription>
            </DialogHeader>
            {form.kind === "rate" ? (
              <RateForm participantId={form.attendee.participantId} onDone={backToList} />
            ) : (
              <ReportForm participantId={form.attendee.participantId} onDone={backToList} />
            )}
            <Button type="button" variant="ghost" onClick={backToList} className="sm:self-start">
              Volver a la lista
            </Button>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="pr-6 leading-snug">Inscritos en {courseName}</DialogTitle>
              <DialogDescription>
                Calificar es opcional. Si algo salió mal con una persona, puedes reportarla.
              </DialogDescription>
            </DialogHeader>
            <ul className="divide-y">
              {attendees.map((attendee) => (
                <li key={attendee.participantId} className="flex flex-col gap-2 py-3">
                  <p className="break-words font-semibold">{attendee.name}</p>
                  <FeedbackStatus
                    feedback={attendee}
                    report={
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        aria-label={`Reportar a ${attendee.name}`}
                        onClick={() => setForm({ kind: "report", attendee })}
                      >
                        Reportar
                      </Button>
                    }
                    rate={
                      <Button
                        type="button"
                        size="sm"
                        aria-label={`Calificar a ${attendee.name}`}
                        onClick={() => setForm({ kind: "rate", attendee })}
                      >
                        Calificar
                      </Button>
                    }
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
