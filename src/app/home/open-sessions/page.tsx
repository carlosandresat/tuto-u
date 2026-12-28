import Link from "next/link";
import { JoinFooter } from "@/components/open-sessions/join-footer";
import { OpenSessionCard, OpenSessionGrid } from "@/components/open-sessions/open-session-card";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCourses } from "@/data/courses";
import { canPublishOpenSessions, getUpcomingOpenSessions } from "@/data/open-sessions";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import { JOIN_DEADLINE_HOURS } from "@/lib/open-session-rules";

export default async function OpenSessions({
  searchParams,
}: {
  searchParams: Promise<{ course?: string | string[] }>;
}) {
  const [{ course }, sessions, courses, canPublish] = await Promise.all([
    searchParams,
    getUpcomingOpenSessions(),
    getCourses(),
    canPublishOpenSessions(),
  ]);

  // Una materia que no existe equivale a no filtrar.
  const selected = courses.find(({ id }) => id.toString() === course) ?? null;
  const visible = selected
    ? sessions.filter((session) => session.courseId === selected.id)
    : sessions;
  // Solo materias con alguna sesión, más la elegida aunque no tenga.
  const options = courses.filter(
    ({ id }) => id === selected?.id || sessions.some((session) => session.courseId === id)
  );

  return (
    <PageContainer size="2xl" className="min-h-screen gap-6">
      <div className="flex w-full flex-col gap-2">
        <h1 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight">
          Tutorías abiertas
        </h1>
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <p className="max-w-3xl text-muted-foreground">
            Una sesión para varias personas: únete al instante, sin esperar respuesta. La inscripción
            cierra {JOIN_DEADLINE_HOURS} horas antes del inicio.
          </p>
          {canPublish && (
            <Button asChild className="shrink-0">
              <Link href="/home/open-sessions/new">Publicar</Link>
            </Button>
          )}
        </div>
      </div>

      {options.length > 0 && (
        <nav aria-label="Filtrar por materia" className="w-full">
          <ul className="flex flex-wrap gap-2">
            {[null, ...options].map((option) => {
              const isSelected = option?.id === selected?.id;
              return (
                <li key={option?.id ?? "all"}>
                  <Button
                    asChild
                    size="sm"
                    variant={isSelected ? "default" : "outline"}
                    className="h-auto min-h-9 whitespace-normal"
                  >
                    <Link
                      href={
                        option ? `/home/open-sessions?course=${option.id}` : "/home/open-sessions"
                      }
                      aria-current={isSelected ? "true" : undefined}
                    >
                      {option?.name ?? "Todas"}
                    </Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {visible.length === 0 ? (
        <Card className="w-full">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-muted-foreground">
              {selected
                ? `Por ahora no hay tutorías abiertas de ${selected.name}.`
                : "Por ahora no hay tutorías abiertas."}
            </p>
            <Button asChild variant="outline">
              <Link href={selected ? `/request?course=${selected.id}` : "/request"}>
                Solicitar una tutoría individual
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex w-full flex-col gap-4">
          <p className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
          <OpenSessionGrid>
            {visible.map((session) => (
              <li key={session.id}>
                <OpenSessionCard session={session} footer={<JoinFooter session={session} />} />
              </li>
            ))}
          </OpenSessionGrid>
        </div>
      )}
    </PageContainer>
  );
}
