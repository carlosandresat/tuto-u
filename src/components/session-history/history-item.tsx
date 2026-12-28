import { Star } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatSessionPrice } from "@/components/mentor-badge";
import { RateDialog } from "@/components/rate-dialog";
import { ReportSessionDialog } from "@/components/report-session-dialog";
import type { HistoryResult, SessionHistoryItem } from "@/data/session-history";
import { formatAppClock, formatAppDate } from "@/lib/app-time";
import { getSessionStatusLabel } from "@/lib/session-status";
import { formatDurationShort } from "@/lib/slot-groups";

const RESULT_VARIANTS: Record<HistoryResult, BadgeProps["variant"]> = {
  completed: "default",
  canceled: "destructive",
  rejected: "destructive",
  unanswered: "secondary",
};

/** Calificar y reportar mientras dure el plazo; después, solo lo que hizo el usuario. */
function OwnRating({ item }: { item: SessionHistoryItem }) {
  if (item.canRate) {
    return (
      <div className="flex gap-2">
        <ReportSessionDialog buttonText="Reportar" sessionId={item.sessionId} />
        <RateDialog buttonText="Calificar" role={item.role} sessionId={item.sessionId} />
      </div>
    );
  }
  if (item.reported) {
    return <p className="text-sm text-muted-foreground">Reportaste esta tutoría</p>;
  }
  if (item.ownRating !== null) {
    return (
      <p className="flex items-center gap-1 text-sm">
        Tu calificación: {item.ownRating}
        <Star className="size-4 fill-yellow-200" aria-hidden />
      </p>
    );
  }
  return <p className="text-sm text-muted-foreground">No la calificaste</p>;
}

export function HistoryItem({ item }: { item: SessionHistoryItem }) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 pb-2">
        <CardTitle className="min-w-0 break-words text-lg">{item.courseName}</CardTitle>
        <Badge variant={RESULT_VARIANTS[item.result]} className="shrink-0">
          {item.result === "completed" ? "Completada" : getSessionStatusLabel(item.result)}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 text-sm text-muted-foreground">
          <p className="break-words">
            {item.role === "student" ? "Tutor" : "Estudiante"}: {item.withName}
          </p>
          <p>
            {formatAppDate(item.sessionDateTime)} · {formatAppClock(item.sessionDateTime)}
          </p>
          <p>
            {formatDurationShort(item.duration)} · {formatSessionPrice(item.price)} ·{" "}
            {item.online ? "Online" : "Presencial"}
          </p>
        </div>
        {item.result === "completed" && (
          <div className="sm:shrink-0">
            <OwnRating item={item} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
