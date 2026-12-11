import { auth } from "@/auth";
import { getSessionCalendarEvent } from "@/data/sessions";
import { buildSessionIcs, sessionIcsFilename } from "@/lib/ics";

/** Descarga el .ics de una sesión aceptada ("Agregar a mi calendario"). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // Sin sesión es 401; cualquier otro fallo (p. ej. de la base) debe verse
  // como error del servidor, no disfrazarse de "no autorizado".
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("No autorizado", { status: 401 });
  }

  const { id } = await params;
  const event = await getSessionCalendarEvent(Number(id));
  if (!event) {
    return new Response("Sesión no encontrada", { status: 404 });
  }

  return new Response(buildSessionIcs(event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${sessionIcsFilename(event.sessionId)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
