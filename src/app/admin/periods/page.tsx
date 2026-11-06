import { PageContainer } from "@/components/page-container";
import { AdminNav } from "@/components/admin/admin-nav";
import { PeriodForm } from "@/components/admin/period-form";
import { DeletePeriodButton } from "@/components/admin/delete-period-button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAllAcademicPeriods } from "@/data/academic-periods";
import { formatPeriodDay, type PeriodStatus } from "@/lib/academic-period";

const statusLabel: Record<PeriodStatus, string> = {
  past: "Finalizado",
  current: "Vigente",
  future: "Próximo",
};

export default async function AdminPeriodsPage() {
  const periods = await getAllAcademicPeriods();

  return (
    <PageContainer size="2xl">
      <AdminNav />
      <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight w-full mb-6">
        Periodos académicos
      </h1>

      <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Periodos</CardTitle>
            <CardDescription>
              Dos semestres y un intensivo por año. El admin de mentores gestiona
              los mentores de cada semestre en /mentors.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {periods.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay periodos.</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {periods.map((period) => (
                  <li
                    key={period.id}
                    className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{period.label}</p>
                        <Badge variant={period.status === "current" ? "default" : "outline"}>
                          {statusLabel[period.status]}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {formatPeriodDay(period.startsOn)} → {formatPeriodDay(period.endsOn)}
                        {period.isRegular && ` · ${period.mentorCount} mentor(es)`}
                      </p>
                    </div>
                    {period.status === "future" && period.mentorCount === 0 && (
                      <DeletePeriodButton periodId={period.id} label={period.label} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Nuevo periodo</CardTitle>
          </CardHeader>
          <CardContent>
            <PeriodForm />
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
