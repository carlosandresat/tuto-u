import { auth } from "@/auth";
import { getAccountExport } from "@/data/account-export";
import { getAppDateKey } from "@/lib/app-time";

/** Descarga los datos de la cuenta de la sesión en JSON. */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("No autorizado", { status: 401 });
  }

  const data = await getAccountExport();
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tuto-u-mis-datos-${getAppDateKey(new Date())}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
