import Link from "next/link";
import { PageContainer } from "@/components/page-container";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MentorListEditor } from "@/components/mentors/mentor-list-editor";
import { getMentorAssignments, getMentorPeriods } from "@/data/mentors";
import { formatPeriodDay, type PeriodStatus } from "@/lib/academic-period";
import { cn } from "@/lib/utils";

const statusLabel: Record<PeriodStatus, string> = {
  past: "Finalizado",
  current: "Vigente",
  future: "Próximo",
};

type Props = {
  searchParams: Promise<{ period?: string }>;
};

export default async function MentorsPage({ searchParams }: Props) {
  const { period: periodParam } = await searchParams;
  const periods = await getMentorPeriods();

  // Sin selección explícita: el vigente, si no el próximo más cercano, si no el más reciente.
  const selected =
    periods.find((p) => p.id === Number(periodParam)) ??
    periods.find((p) => p.status === "current") ??
    periods.filter((p) => p.status === "future").at(-1) ??
    periods[0];
  const mentors = selected ? await getMentorAssignments(selected.id) : [];

  return (
    <PageContainer size="xl" className="space-y-6">
      <h1 className="scroll-m-20 text-3xl font-semibold tracking-tight w-full text-left">
        Mentores
      </h1>
      <p className="text-muted-foreground w-full text-left">
        Los mentores del semestre en curso aparecen con la etiqueta &quot;Mentor&quot; y
        dictan los cursos de nivelación sin costo. Durante el intensivo siguen
        activos los del semestre anterior.
      </p>

      <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Semestres</CardTitle>
            <CardDescription>
              Escoge uno para ver sus mentores. Los periodos los crea un
              administrador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {periods.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aún no hay semestres. Pide a un administrador que los cree.
              </p>
            ) : (
              <ul className="space-y-2">
                {periods.map((period) => (
                  <li key={period.id}>
                    <Link
                      href={`/mentors?period=${period.id}`}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border p-3 transition-colors hover:bg-secondary",
                        selected?.id === period.id && "border-primary"
                      )}
                    >
                      <div>
                        <p className="font-medium">{period.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatPeriodDay(period.startsOn)} → {formatPeriodDay(period.endsOn)} ·{" "}
                          {period.mentorCount} mentor(es)
                        </p>
                      </div>
                      <Badge variant={period.status === "current" ? "default" : "outline"}>
                        {statusLabel[period.status]}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>
              {selected ? `Mentores ${selected.label}` : "Mentores del semestre"}
            </CardTitle>
            <CardDescription>
              {selected
                ? `${formatPeriodDay(selected.startsOn)} → ${formatPeriodDay(selected.endsOn)}`
                : "Cuando haya un semestre podrás agregar mentores."}
            </CardDescription>
          </CardHeader>
          {selected && (
            <CardContent>
              <MentorListEditor key={selected.id} period={selected} mentors={mentors} />
            </CardContent>
          )}
        </Card>
      </div>
    </PageContainer>
  );
}
