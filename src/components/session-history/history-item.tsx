import { FeedbackStatus } from "@/components/open-sessions/feedback-status";
import {
  AttendeesFeedbackDialog,
  RateTutorDialog,
  ReportTutorDialog,
} from "@/components/open-sessions/feedback-dialogs";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatSessionPrice } from "@/components/mentor-badge";
import { RateDialog } from "@/components/rate-dialog";
import { ReportSessionDialog } from "@/components/report-session-dialog";
import type {
  HistoryResult,
  OpenHistoryItem,
  OpenHistoryResult,
  SessionHistoryItem,
} from "@/data/session-history";
import { formatAppClock, formatAppDate } from "@/lib/app-time";
import { formatPricePerPerson, hasEnded } from "@/lib/open-session-rules";
import { getSessionStatusLabel } from "@/lib/session-status";
import { formatDurationShort } from "@/lib/slot-groups";

const RESULT_BADGES: Record<
  HistoryResult | OpenHistoryResult,
  { label: string; variant: BadgeProps["variant"] }
> = {
  completed: { label: "Completada", variant: "default" },
  canceled: { label: getSessionStatusLabel("canceled"), variant: "destructive" },
  rejected: { label: getSessionStatusLabel("rejected"), variant: "destructive" },
  unanswered: { label: getSessionStatusLabel("unanswered"), variant: "secondary" },
  empty: { label: "Sin inscritos", variant: "secondary" },
};

/** Lo que el usuario opinó y lo que todavía puede hacer; nada si la tutoría no se dio. */
function OwnFeedback({ item }: { item: SessionHistoryItem }) {
  if (item.kind === "open" && item.role === "tutor") {
    return item.result === "completed" ? <AttendeesFeedback item={item} /> : null;
  }
  if (!item.feedback) return null;
  return (
    <FeedbackStatus
      feedback={item.feedback}
      report={
        item.kind === "open" ? (
          <ReportTutorDialog participantId={item.participantId} tutorName={item.withName} />
        ) : (
          <ReportSessionDialog buttonText="Reportar" sessionId={item.sessionId} />
        )
      }
      rate={
        item.kind === "open" ? (
          <RateTutorDialog participantId={item.participantId} tutorName={item.withName} />
        ) : (
          <RateDialog buttonText="Calificar" role={item.role} sessionId={item.sessionId} />
        )
      }
    />
  );
}

function AttendeesFeedback({ item }: { item: Extract<OpenHistoryItem, { role: "tutor" }> }) {
  const rated = item.attendees.filter(({ ownRating }) => ownRating !== null).length;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {rated > 0 && (
        <p>
          Calificaste a {rated} de {item.attendees.length}
        </p>
      )}
      {item.attendees.some(({ canReport }) => canReport) && (
        <AttendeesFeedbackDialog courseName={item.courseName} attendees={item.attendees} />
      )}
    </div>
  );
}

/** "Tutor: …", "Estudiante: …" o "8 inscritos". */
function describeOthers(item: SessionHistoryItem): string {
  if (item.kind === "open" && item.role === "tutor") {
    const count = item.attendees.length;
    return count === 0 ? "Nadie se unió" : count === 1 ? "1 inscrito" : `${count} inscritos`;
  }
  return `${item.role === "student" ? "Tutor" : "Estudiante"}: ${item.withName}`;
}

export function HistoryItem({ item }: { item: SessionHistoryItem }) {
  const { label, variant } =
    item.result === "completed" && !hasEnded(item.sessionDateTime, item.duration)
      ? { label: "En curso", variant: "secondary" as const }
      : RESULT_BADGES[item.result];
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-2">
        <CardTitle className="min-w-0 break-words text-lg">{item.courseName}</CardTitle>
        <Badge variant={variant} className="shrink-0">
          {label}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 text-sm text-muted-foreground">
          {item.kind === "open" && (
            <p className="font-medium text-foreground">
              Tutoría abierta{item.role === "tutor" && " que publicaste"}
            </p>
          )}
          <p className="break-words">{describeOthers(item)}</p>
          <p>
            {formatAppDate(item.sessionDateTime)} · {formatAppClock(item.sessionDateTime)}
          </p>
          <p>
            {formatDurationShort(item.duration)} ·{" "}
            {item.kind === "open" ? formatPricePerPerson(item.price) : formatSessionPrice(item.price)}{" "}
            · {item.online ? "Online" : "Presencial"}
          </p>
        </div>
        <div className="sm:shrink-0">
          <OwnFeedback item={item} />
        </div>
      </CardContent>
    </Card>
  );
}
