import Link from "next/link";
import { OpenSessionDetails, OpenSessionStateBadge } from "@/components/open-sessions/open-session-details";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { OpenSessionListing } from "@/data/open-sessions";

/** Tarjeta de una tutoría abierta. Lo que puede hacer quien la mira va en `footer`. */
export function OpenSessionCard({
  session,
  showTutor = true,
  corner,
  children,
  footer,
}: {
  session: OpenSessionListing;
  showTutor?: boolean;
  /** Esquina superior derecha, p. ej. el botón de cerrar. */
  corner?: React.ReactNode;
  /** Datos que solo ve quien está dentro. */
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="gap-1 pb-4">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <OpenSessionStateBadge state={session.state} />
          {corner}
        </div>
        <CardTitle className="text-xl">{session.courseName}</CardTitle>
        <CardDescription className="break-words text-base text-foreground">
          {session.topic}
        </CardDescription>
        {showTutor && (
          <p className="text-sm text-muted-foreground">
            Con{" "}
            {session.tutorUsername ? (
              <Link
                href={`/${session.tutorUsername}/profile`}
                className="text-foreground underline underline-offset-4"
              >
                {session.tutorName}
              </Link>
            ) : (
              <span className="text-foreground">{session.tutorName}</span>
            )}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <OpenSessionDetails session={session} />
        {children}
      </CardContent>
      {footer && <CardFooter className="flex-wrap gap-2">{footer}</CardFooter>}
    </Card>
  );
}

/** Rejilla de tarjetas, igual en el inicio y en la lista completa. */
export function OpenSessionGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul className="grid w-full grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{children}</ul>
  );
}
