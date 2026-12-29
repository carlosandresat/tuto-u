import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AccountSuspension } from "@/components/admin/account-suspension";
import { CloseReportDialog } from "@/components/admin/close-report-dialog";
import type { getReports } from "@/data/admin-reports";
import { formatAppDateTime } from "@/lib/app-time";

type Report = Awaited<ReturnType<typeof getReports>>[number];

const OUTCOME_LABELS: Record<string, string> = {
  resolved: "Válido",
  dismissed: "Infundado",
};

const STATUS_LABELS: Record<string, string> = {
  requested: "Solicitada",
  accepted: "Aceptada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  canceled: "Cancelada",
  completed: "Completada",
  // Tutorías abiertas.
  published: "Publicada",
};

export function ReportCard({ report }: { report: Report }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">
            Reporte de {report.reporterFullname}
          </CardTitle>
          <span className="text-sm text-muted-foreground">
            {formatAppDateTime(report.createdAt)}
          </span>
        </div>
        <CardDescription>
          {report.isOpenSession ? "Tutoría abierta" : "Sesión"} de {report.sessionCourse} —{" "}
          {report.sessionTopic}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="whitespace-pre-wrap break-words">{report.description}</p>

        <div className="grid gap-4 sm:grid-cols-2 text-sm border-t pt-4">
          <div>
            <p className="font-semibold">Reportado por</p>
            <p>{report.reporterFullname}</p>
            <p className="text-muted-foreground">{report.reporterEmail}</p>
            {report.reporterWhatsapp && (
              <p className="text-muted-foreground">
                WhatsApp: {report.reporterWhatsapp}
              </p>
            )}
            <div className="mt-3">
              <AccountSuspension account={report.reporterAccount} />
            </div>
          </div>
          <div>
            <p className="font-semibold">Contraparte</p>
            <p>{report.counterpartFullname}</p>
            <p className="text-muted-foreground">{report.counterpartEmail}</p>
            {report.counterpartWhatsapp && (
              <p className="text-muted-foreground">
                WhatsApp: {report.counterpartWhatsapp}
              </p>
            )}
            <div className="mt-3">
              <AccountSuspension account={report.counterpartAccount} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
          <Badge variant="outline">
            {STATUS_LABELS[report.sessionStatus] ?? report.sessionStatus}
          </Badge>
          <span>Sesión programada: {formatAppDateTime(report.sessionDateTime)}</span>
        </div>

        <div className="border-t pt-4 text-sm">
          {report.status === "open" ? (
            <CloseReportDialog
              reportId={report.reportId}
              reporterName={report.reporterFullname}
            />
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {OUTCOME_LABELS[report.status] ?? report.status}
                </Badge>
                <span className="text-muted-foreground">
                  Cerrado
                  {report.resolvedByFullname && ` por ${report.resolvedByFullname}`}
                  {report.resolvedAt && ` el ${formatAppDateTime(report.resolvedAt)}`}
                </span>
              </div>
              {report.adminNotes && (
                <p className="whitespace-pre-wrap break-words">
                  <span className="font-semibold">Nota interna:</span> {report.adminNotes}
                </p>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
