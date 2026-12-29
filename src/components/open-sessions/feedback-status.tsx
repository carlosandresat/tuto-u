import { Star } from "lucide-react";
import type { Feedback } from "@/lib/feedback-rules";

/** Lo que la persona ya opinó de una tutoría y los botones de lo que aún puede hacer. */
export function FeedbackStatus({
  feedback: { ownRating, reported, canRate, canReport },
  report,
  rate,
}: {
  feedback: Feedback;
  /** Botones; solo se muestran mientras se puedan usar. */
  report: React.ReactNode;
  rate: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {ownRating !== null && (
        <p className="flex items-center gap-1">
          Tu calificación: {ownRating}
          <Star className="size-4 fill-yellow-200" aria-hidden />
        </p>
      )}
      {reported && <p className="text-muted-foreground">Enviaste un reporte</p>}
      {ownRating === null && !reported && !canRate && (
        <p className="text-muted-foreground">
          {canReport ? "Podrás calificar cuando termine." : "Sin calificar"}
        </p>
      )}
      {canReport && (
        <div className="flex gap-2">
          {report}
          {canRate && rate}
        </div>
      )}
    </div>
  );
}
