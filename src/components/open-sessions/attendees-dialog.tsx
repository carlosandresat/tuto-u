import { ContactLinks } from "@/components/open-sessions/contact-links";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { TaughtOpenSession } from "@/data/open-sessions";

/** Lista de inscritos con su contacto. Solo se usa en la tarjeta del tutor. */
export function AttendeesDialog({
  courseName,
  attendees,
  leftNames,
}: Pick<TaughtOpenSession, "courseName" | "attendees" | "leftNames">) {
  if (attendees.length === 0 && leftNames.length === 0) {
    return <p className="text-sm text-muted-foreground">Sin inscritos.</p>;
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full">
          Ver inscritos ({attendees.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-h-[80dvh] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-6 leading-snug">Inscritos en {courseName}</DialogTitle>
          <DialogDescription>
            Solo tú ves esta lista. Cada inscrito ve cuántos cupos quedan, no quiénes son los demás.
          </DialogDescription>
        </DialogHeader>
        {attendees.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ahora mismo no hay inscritos.</p>
        ) : (
          <ul className="divide-y">
            {attendees.map((attendee) => (
              <li key={attendee.participantId} className="flex flex-col gap-2 py-3">
                <p className="font-semibold">{attendee.name}</p>
                <ContactLinks contact={attendee} />
              </li>
            ))}
          </ul>
        )}
        {leftNames.length > 0 && (
          <p className="text-sm text-muted-foreground">Salieron: {leftNames.join(", ")}.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
