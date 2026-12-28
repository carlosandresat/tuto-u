"use client";

import { Star } from "lucide-react";
import { RateDialog } from "@/components/rate-dialog";
import { ReportSessionDialog } from "@/components/report-session-dialog";

/**
 * Pie de la tarjeta de una sesión aceptada que ya empezó. Se puede reportar desde el
 * inicio, también después de calificar, y calificar solo cuando termina.
 */
export function SessionFeedback({
  sessionId,
  role,
  rate,
  reported,
  ended,
}: {
  sessionId: number;
  role: "student" | "tutor";
  /** La nota que puso el usuario. */
  rate: number | null;
  /** El usuario ya reportó esta sesión: no puede calificarla ni reportarla otra vez. */
  reported: boolean;
  ended: boolean;
}) {
  if (reported) {
    return <p className="text-sm text-muted-foreground">Reportaste esta tutoría</p>;
  }

  return (
    <>
      <ReportSessionDialog buttonText="Reportar" sessionId={sessionId} />
      {rate !== null ? (
        <p className="flex items-center gap-2">
          <span className="sr-only">Tu calificación:</span>
          {rate} <Star className="h-6 w-6 fill-yellow-200" aria-hidden />
        </p>
      ) : ended ? (
        <RateDialog buttonText="Calificar" role={role} sessionId={sessionId} />
      ) : (
        <p className="text-sm text-muted-foreground">Podrás calificarla cuando termine.</p>
      )}
    </>
  );
}
