import { Star } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DismissButton } from "@/components/open-sessions/action-dialogs";
import {
  AttendeesFeedbackDialog,
  RateTutorDialog,
  ReportTutorDialog,
} from "@/components/open-sessions/feedback-dialogs";
import { RateDialog } from "@/components/rate-dialog";
import { ReportSessionDialog } from "@/components/report-session-dialog";
import { getPendingOpenRatings, type PendingAttendeeRatings } from "@/data/open-session-feedback";
import { getPendingRatings } from "@/data/sessions";
import { formatAppClock, formatAppWeekdayDate } from "@/lib/app-time";
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";

function PendingRow({
  courseName,
  detail,
  start,
  children,
}: {
  courseName: string;
  detail: string;
  start: Date;
  /** Botones de la fila. */
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">{courseName}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
        <p className="text-sm text-muted-foreground first-letter:uppercase">
          {formatAppWeekdayDate(start)} · {formatAppClock(start)}
        </p>
      </div>
      <div className="flex gap-2 sm:shrink-0">{children}</div>
    </li>
  );
}

/** Para el tutor calificar es opcional: una fila por tutoría abierta, y puede ocultarla. */
function PendingAttendees({ sessions }: { sessions: PendingAttendeeRatings[] }) {
  return (
    <Card className="w-full mt-6">
      <CardHeader className="pb-2">
        <CardTitle className="text-xl">Califica a tus inscritos, si quieres</CardTitle>
        <CardDescription>
          Es opcional: puedes ocultar la tutoría y calificar después desde tu historial, hasta{" "}
          {RATING_PROMPT_DAYS} días después.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {sessions.map(({ openSessionId, courseName, startsAt, attendees }) => (
            <PendingRow
              key={openSessionId}
              courseName={courseName}
              detail={`Tutoría abierta · ${attendees.filter(({ canRate }) => canRate).length} de ${
                attendees.length
              } por calificar`}
              start={startsAt}
            >
              <AttendeesFeedbackDialog courseName={courseName} attendees={attendees} />
              <DismissButton openSessionId={openSessionId} courseName={courseName} />
            </PendingRow>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/**
 * Aviso dentro de la app con las tutorías terminadas que el usuario aún no
 * califica. Reemplaza al correo de recordatorio: no envía nada, solo se ve al
 * entrar a /home. Las tarjetas de sesión dejan de mostrar una tutoría a las
 * 60 h; aquí sigue apareciendo hasta `RATING_PROMPT_DAYS` días.
 */
export async function PendingRatings() {
  const [individual, open] = await Promise.all([getPendingRatings(), getPendingOpenRatings()]);
  const pending = [
    ...individual.map((item) => ({
      key: `individual-${item.sessionId}`,
      courseName: item.courseName,
      detail: `${item.role === "student" ? "Tutor" : "Estudiante"}: ${item.withName}`,
      start: item.sessionDateTime,
      buttons: (
        <>
          <ReportSessionDialog buttonText="Reportar" sessionId={item.sessionId} />
          <RateDialog buttonText="Calificar" role={item.role} sessionId={item.sessionId} />
        </>
      ),
    })),
    ...open.asStudent.map(({ participantId, courseName, tutorName, startsAt }) => ({
      key: `open-${participantId}`,
      courseName,
      detail: `Tutoría abierta · Tutor: ${tutorName}`,
      start: startsAt,
      buttons: (
        <>
          <ReportTutorDialog participantId={participantId} tutorName={tutorName} />
          <RateTutorDialog participantId={participantId} tutorName={tutorName} />
        </>
      ),
    })),
  ].sort((a, b) => b.start.getTime() - a.start.getTime());

  return (
    <>
      {pending.length > 0 && (
        <Card className="w-full mt-6 border-yellow-500/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Star className="h-5 w-5 shrink-0 fill-yellow-200" />
              {pending.length === 1
                ? "Tienes una tutoría por calificar"
                : `Tienes ${pending.length} tutorías por calificar`}
            </CardTitle>
            <CardDescription>
              Cuéntanos cómo te fue. Si algo salió mal, puedes reportarla. Puedes
              hacerlo hasta {RATING_PROMPT_DAYS} días después de la tutoría.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {pending.map(({ key, courseName, detail, start, buttons }) => (
                <PendingRow key={key} courseName={courseName} detail={detail} start={start}>
                  {buttons}
                </PendingRow>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {open.asTutor.length > 0 && <PendingAttendees sessions={open.asTutor} />}
    </>
  );
}
