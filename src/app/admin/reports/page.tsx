import { PageContainer } from "@/components/page-container";
import { AdminNav } from "@/components/admin/admin-nav";
import { ReportCard } from "@/components/admin/report-card";
import { getReports } from "@/data/admin-reports";

export default async function AdminReportsPage() {
  const reports = await getReports();
  const open = reports.filter((report) => report.status === "open");
  const closed = reports.filter((report) => report.status !== "open");

  return (
    <PageContainer size="2xl">
      <AdminNav />
      <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight w-full mb-6">
        Reportes de sesiones
      </h1>

      {reports.length === 0 ? (
        <p className="text-muted-foreground text-center w-full py-12">
          No hay reportes registrados por el momento.
        </p>
      ) : (
        <div className="flex flex-col gap-10 w-full">
          <section aria-labelledby="open-reports" className="flex flex-col gap-4">
            <h2 id="open-reports" className="text-xl font-semibold tracking-tight">
              Abiertos ({open.length})
            </h2>
            {open.length === 0 && (
              <p className="text-muted-foreground">No hay reportes por revisar.</p>
            )}
            {open.map((report) => (
              <ReportCard key={report.reportId} report={report} />
            ))}
          </section>
          {closed.length > 0 && (
            <section aria-labelledby="closed-reports" className="flex flex-col gap-4">
              <h2 id="closed-reports" className="text-xl font-semibold tracking-tight">
                Cerrados ({closed.length})
              </h2>
              {closed.map((report) => (
                <ReportCard key={report.reportId} report={report} />
              ))}
            </section>
          )}
        </div>
      )}
    </PageContainer>
  );
}
