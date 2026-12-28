import Link from "next/link";
import { JoinDialog } from "@/components/open-sessions/action-dialogs";
import { Button } from "@/components/ui/button";
import type { OpenSessionForViewer } from "@/data/open-sessions";
import { formatAppClock, formatAppWeekdayDate } from "@/lib/app-time";
import { JOIN_DEADLINE_HOURS, formatPricePerPerson } from "@/lib/open-session-rules";
import { capitalizeFirstLetter } from "@/lib/utils";

/** Qué puede hacer quien mira la tarjeta: unirse, ir a la suya o saber por qué no puede. */
export function JoinFooter({ session }: { session: OpenSessionForViewer }) {
  if (session.viewer !== "none") {
    return (
      <>
        <p className="w-full text-sm font-medium">
          {session.viewer === "tutor" ? "La publicaste tú." : "Ya estás en esta tutoría."}
        </p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/home#tutorias-abiertas">Ver en mi inicio</Link>
        </Button>
      </>
    );
  }
  if (session.state !== "open") {
    return (
      <p className="text-sm text-muted-foreground">
        {session.state === "full"
          ? "Ya no quedan cupos."
          : `La inscripción cerró ${JOIN_DEADLINE_HOURS} horas antes del inicio.`}
      </p>
    );
  }
  return (
    <JoinDialog
      openSessionId={session.id}
      courseName={session.courseName}
      tutorName={session.tutorName}
      when={`${capitalizeFirstLetter(formatAppWeekdayDate(session.startsAt))}, ${formatAppClock(session.startsAt)}`}
      where={session.online ? "Online" : session.place ?? ""}
      price={formatPricePerPerson(session.price)}
    />
  );
}
