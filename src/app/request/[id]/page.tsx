import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageContainer } from "@/components/page-container";
import { formatSessionPrice } from "@/components/mentor-badge";
import { getRequestSummary } from "@/data/sessions";
import { APP_TIME_ZONE_LABEL, formatAppClock, formatAppWeekdayDate } from "@/lib/app-time";
import { formatDurationShort } from "@/lib/slot-groups";
import {
  getDisplayStatus,
  getSessionStatusLabel,
  RESPONSE_DEADLINE_LABEL,
} from "@/lib/session-status";

export default async function RequestSentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const request = await getRequestSummary(Number(id));
  if (!request) {
    notFound();
  }

  const tutorName = `${request.tutor.firstname} ${request.tutor.lastname}`;
  const displayStatus = getDisplayStatus(request.status, request.sessionDateTime);
  const unanswered = displayStatus === "unanswered";
  const rows = [
    {
      label: "Día",
      value: `${formatAppWeekdayDate(request.sessionDateTime)} · ${formatAppClock(request.sessionDateTime)}`,
    },
    { label: "Tutor", value: tutorName },
    {
      label: "Duración",
      value: `${formatDurationShort(request.duration)} · ${formatSessionPrice(Number(request.price))}`,
    },
    { label: "Lugar", value: request.online ? "Online" : request.place ?? "A disposición del tutor" },
    { label: "Tema", value: request.topic },
  ];

  return (
    <PageContainer size="xl" clearNavbar={false} className="flex flex-col items-center gap-6 md:min-h-screen">
      <div className="flex w-full max-w-lg flex-col items-center gap-3 text-center">
        <div className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
          {unanswered ? (
            <Hourglass className="size-8" aria-hidden />
          ) : (
            <Check className="size-8" aria-hidden />
          )}
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">
          {unanswered ? "Solicitud sin respuesta" : "Solicitud enviada"}
        </h1>
        <p className="text-muted-foreground">
          {unanswered
            ? `${request.tutor.firstname} no respondió a tiempo. Puedes buscar otro tutor para esta materia.`
            : `${request.tutor.firstname} puede aceptarla hasta ${RESPONSE_DEADLINE_LABEL} antes de la sesión. Te avisaremos por correo cuando responda.`}
        </p>
      </div>

      <Card className="w-full max-w-lg">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="text-lg">{request.course.name}</CardTitle>
          <Badge variant="secondary">{getSessionStatusLabel(displayStatus)}</Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <dl className="flex flex-col gap-2 text-sm">
            {rows.map((row) => (
              <div key={row.label} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="text-right first-letter:uppercase">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
        </CardContent>
      </Card>

      {unanswered ? (
        <Button asChild size="lg" className="h-12 w-full max-w-lg text-base">
          <Link href={`/request?course=${request.course.id}`}>Buscar otro tutor</Link>
        </Button>
      ) : (
        <section aria-labelledby="next-steps" className="flex w-full max-w-lg flex-col gap-3">
          <h2 id="next-steps" className="font-semibold">
            ¿Qué sigue?
          </h2>
          <ol className="flex flex-col gap-3 text-sm">
            <li className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                1
              </span>
              El tutor acepta o rechaza la solicitud. Si la acepta, verás su WhatsApp y su correo
              para coordinar.
            </li>
            <li className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs">
                2
              </span>
              Después de la sesión, califícala desde tus tutorías.
            </li>
          </ol>
        </section>
      )}

      <Button
        asChild
        size="lg"
        variant={unanswered ? "outline" : "default"}
        className="h-12 w-full max-w-lg text-base"
      >
        <Link href="/home">Ver mis tutorías</Link>
      </Button>
    </PageContainer>
  );
}
