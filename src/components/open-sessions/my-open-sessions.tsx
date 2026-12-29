import Link from "next/link";
import { CalendarPlus, Video } from "lucide-react";
import { CancelOpenSessionDialog, LeaveDialog } from "@/components/open-sessions/action-dialogs";
import { AttendeesDialog } from "@/components/open-sessions/attendees-dialog";
import { ContactLinks } from "@/components/open-sessions/contact-links";
import {
  AttendeesFeedbackDialog,
  RateTutorDialog,
  ReportTutorDialog,
} from "@/components/open-sessions/feedback-dialogs";
import { FeedbackStatus } from "@/components/open-sessions/feedback-status";
import { OpenSessionCard, OpenSessionGrid } from "@/components/open-sessions/open-session-card";
import { Button } from "@/components/ui/button";
import {
  getJoinedOpenSessions,
  getTaughtOpenSessions,
  type JoinedOpenSession,
  type TaughtOpenSession,
} from "@/data/open-sessions";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import { isUpcomingState } from "@/lib/open-session-rules";

/** Videollamada y calendario: iguales para el tutor y para un inscrito. */
function SessionLinks({ session }: { session: TaughtOpenSession | JoinedOpenSession }) {
  return (
    <>
      {session.meetingUrl && (
        <p className="flex gap-2">
          <Video className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <a
            href={session.meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            Entrar a la videollamada
          </a>
        </p>
      )}
      {isUpcomingState(session.state) && (
        <p className="flex gap-2">
          <CalendarPlus className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <a
            href={`/home/open-sessions/${session.id}/calendar`}
            download
            className="underline underline-offset-4"
          >
            Agregar a mi calendario
          </a>
        </p>
      )}
    </>
  );
}

function TaughtCard({ session }: { session: TaughtOpenSession }) {
  const started = !isUpcomingState(session.state);
  return (
    <OpenSessionCard
      session={session}
      showTutor={false}
      footer={
        started ? (
          session.attendees.length > 0 && (
            <AttendeesFeedbackDialog
              courseName={session.courseName}
              attendees={session.attendees}
            />
          )
        ) : (
          <CancelOpenSessionDialog
            openSessionId={session.id}
            courseName={session.courseName}
            attendeeCount={session.attendees.length}
          />
        )
      }
    >
      <SessionLinks session={session} />
      <AttendeesDialog
        courseName={session.courseName}
        attendees={session.attendees}
        leftNames={session.leftNames}
      />
    </OpenSessionCard>
  );
}

function JoinedCard({ session }: { session: JoinedOpenSession }) {
  const { participantId, tutorName, feedback } = session;
  return (
    <OpenSessionCard
      session={session}
      footer={
        feedback ? (
          <FeedbackStatus
            feedback={feedback}
            report={<ReportTutorDialog participantId={participantId} tutorName={tutorName} />}
            rate={<RateTutorDialog participantId={participantId} tutorName={tutorName} />}
          />
        ) : (
          isUpcomingState(session.state) && (
            <LeaveDialog
              openSessionId={session.id}
              courseName={session.courseName}
              tutorName={tutorName}
            />
          )
        )
      }
    >
      {session.state === "canceled" && (
        <p className="text-sm">
          Esta tutoría se canceló.{session.cancelReason && ` Motivo: ${session.cancelReason}`}
        </p>
      )}
      <SessionLinks session={session} />
      {session.tutorContact && <ContactLinks contact={session.tutorContact} />}
    </OpenSessionCard>
  );
}

/** Sección «Tutorías abiertas» del inicio: las que publicaste y a las que te uniste. */
export async function MyOpenSessions({ canPublish }: { canPublish: boolean }) {
  const [taught, joined] = await Promise.all([getTaughtOpenSessions(), getJoinedOpenSessions()]);
  const isEmpty = taught.length === 0 && joined.length === 0;

  return (
    <section aria-labelledby="tutorias-abiertas" className="mt-24 w-full">
      <h2
        id="tutorias-abiertas"
        className="scroll-mt-36 border-b pb-2 text-3xl font-semibold tracking-tight w-full text-left"
      >
        Tutorías abiertas
      </h2>
      <div className="mt-2 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <p className="text-lg text-muted-foreground">
          {isEmpty
            ? "Un tutor publica una sesión para varias personas y te unes al instante."
            : `Las que publicaste y a las que te uniste. ${APP_TIME_ZONE_LABEL}.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/home/open-sessions">Ver todas</Link>
          </Button>
          {canPublish && (
            <Button asChild>
              <Link href="/home/open-sessions/new">Publicar</Link>
            </Button>
          )}
        </div>
      </div>

      {taught.length > 0 && (
        <div className="mt-6 flex flex-col gap-4">
          <h3 className="text-xl font-semibold">Publicadas por ti</h3>
          <OpenSessionGrid>
            {taught.map((session) => (
              <li key={session.id}>
                <TaughtCard session={session} />
              </li>
            ))}
          </OpenSessionGrid>
        </div>
      )}
      {joined.length > 0 && (
        <div className="mt-6 flex flex-col gap-4">
          <h3 className="text-xl font-semibold">Te uniste</h3>
          <OpenSessionGrid>
            {joined.map((session) => (
              <li key={session.id}>
                <JoinedCard session={session} />
              </li>
            ))}
          </OpenSessionGrid>
        </div>
      )}
    </section>
  );
}
