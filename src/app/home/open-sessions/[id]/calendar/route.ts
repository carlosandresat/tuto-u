import { auth } from "@/auth";
import { getOpenSessionCalendarEvent } from "@/data/open-sessions";
import { buildSessionIcs, openSessionIcsFilename } from "@/lib/ics";

/** Descarga el .ics de una tutoría abierta, para su tutor y sus inscritos. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // Sin sesión es 401; un fallo de la base debe verse como error del servidor.
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("No autorizado", { status: 401 });
  }

  const id = Number((await params).id);
  const event = await getOpenSessionCalendarEvent(id);
  if (!event) {
    return new Response("Sesión no encontrada", { status: 404 });
  }

  return new Response(buildSessionIcs(event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${openSessionIcsFilename(id)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
