import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { PageContainer } from "@/components/page-container";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { REPORT_CONTACT_RETENTION_DAYS } from "@/lib/account-deletion";
import { ACCOUNT_EXPORT_ROUTE } from "@/routes";

export const metadata: Metadata = {
  title: "Tu cuenta y tus datos | Tuto-U",
};

// Fuera de /home a propósito: también la usa quien no ha aceptado los Términos,
// y proxy.ts le cierra el resto de la app.
export default function AccountPage() {
  return (
    <PageContainer size="default" clearNavbar={false} className="min-h-screen">
      <Button variant="link" className="self-start px-0" asChild>
        <Link href="/home/myprofile">
          <ArrowLeft className="mr-2" /> Regresar
        </Link>
      </Button>
      <h1 className="mt-6 w-full scroll-m-20 border-b pb-2 text-left text-3xl font-semibold tracking-tight">
        Tu cuenta y tus datos
      </h1>

      <div className="mt-8 flex w-full flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Descargar mis datos</CardTitle>
            <CardDescription>
              Un archivo JSON con tu cuenta, tu perfil, tus tutorías individuales y abiertas, tus
              calificaciones y comentarios, tus reportes y tus logros.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <a href={ACCOUNT_EXPORT_ROUTE} download>
                <Download className="mr-2 h-4 w-4" /> Descargar
              </a>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-destructive">
          <CardHeader>
            <CardTitle>Eliminar mi cuenta</CardTitle>
            <CardDescription>Esta acción es inmediata y no se puede deshacer.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <ul className="ml-6 list-disc space-y-2">
              <li>
                Borramos tu nombre, correo, WhatsApp, foto, descripción, cursos, horarios, tarifas,
                logros y comentarios.
              </li>
              <li>
                Cancelamos tus tutorías pendientes, también las abiertas que publicaste, y avisamos
                por correo a la otra persona o a los inscritos, con tu nombre.
              </li>
              <li>Sales de las tutorías abiertas a las que te uniste y que no han empezado.</li>
              <li>
                Tus tutorías pasadas y las calificaciones que diste siguen en el historial de las
                otras personas, a nombre de «Cuenta eliminada».
              </li>
              <li>
                Si alguna de tus tutorías tuvo un reporte en los últimos {REPORT_CONTACT_RETENTION_DAYS}{" "}
                días, los administradores conservan tu nombre y tu correo {REPORT_CONTACT_RETENTION_DAYS}{" "}
                días más para atenderlo.
              </li>
            </ul>
            <p>Si quieres una copia de tus datos, descárgala antes.</p>
            <DeleteAccountDialog />
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
