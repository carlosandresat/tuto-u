import { Star } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RateDialog } from "@/components/rate-dialog";
import { ReportSessionDialog } from "@/components/report-session-dialog";
import { getPendingRatings } from "@/data/sessions";
import { formatAppClock, formatAppWeekdayDate } from "@/lib/app-time";
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";

/**
 * Aviso dentro de la app con las tutorías terminadas que el usuario aún no
 * califica. Reemplaza al correo de recordatorio: no envía nada, solo se ve al
 * entrar a /home. Las tarjetas de sesión dejan de mostrar una tutoría a las
 * 60 h; aquí sigue apareciendo hasta `RATING_PROMPT_DAYS` días.
 */
export async function PendingRatings() {
  const pending = await getPendingRatings();
  if (pending.length === 0) {
    return null;
  }

  return (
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
          {pending.map((item) => (
            <li
              key={item.sessionId}
              className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium">{item.courseName}</p>
                <p className="text-sm text-muted-foreground">
                  {item.role === "student" ? "Tutor" : "Estudiante"}:{" "}
                  {item.withName}
                </p>
                <p className="text-sm text-muted-foreground first-letter:uppercase">
                  {formatAppWeekdayDate(item.sessionDateTime)} ·{" "}
                  {formatAppClock(item.sessionDateTime)}
                </p>
              </div>
              <div className="flex gap-2 sm:shrink-0">
                <ReportSessionDialog
                  buttonText="Reportar"
                  sessionId={item.sessionId}
                />
                <RateDialog
                  buttonText="Calificar"
                  role={item.role}
                  sessionId={item.sessionId}
                />
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
