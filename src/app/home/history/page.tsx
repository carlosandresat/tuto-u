import Link from "next/link";
import { PageContainer } from "@/components/page-container";
import { HistoryFilters } from "@/components/session-history/history-filters";
import { HistoryItem } from "@/components/session-history/history-item";
import { HistoryPagination } from "@/components/session-history/history-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getSessionHistory, parseHistoryFilters } from "@/data/session-history";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import { RATING_PROMPT_DAYS } from "@/lib/booking-rules";

export default async function History({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseHistoryFilters(await searchParams);
  const { items, page, totalPages } = await getSessionHistory(filters);
  const isFiltered = filters.role !== null || filters.result !== null;

  return (
    <PageContainer size="xl" className="min-h-screen gap-6">
      <div className="flex w-full flex-col gap-2">
        <h1 className="scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight w-full text-left">
          Historial
        </h1>
        <p className="text-muted-foreground">
          Tus tutorías pasadas, canceladas, rechazadas y sin respuesta. Puedes calificar una
          tutoría cuando termina y reportarla desde que empieza, durante {RATING_PROMPT_DAYS}{" "}
          días.
        </p>
      </div>

      <HistoryFilters filters={filters} />

      {items.length === 0 ? (
        <Card className="w-full">
          <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
            <p className="text-muted-foreground">
              {isFiltered
                ? "No tienes tutorías con estos filtros."
                : "Todavía no tienes tutorías en tu historial."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {isFiltered && (
                <Button asChild variant="outline">
                  <Link href="/home/history">Quitar filtros</Link>
                </Button>
              )}
              <Button asChild>
                <Link href="/request">Solicitar una tutoría</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="flex w-full flex-col gap-4">
          <p className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
          <ul className="flex flex-col gap-4">
            {items.map((item) => (
              <li key={item.kind === "open" ? `open-${item.openSessionId}` : item.sessionId}>
                <HistoryItem item={item} />
              </li>
            ))}
          </ul>
          <HistoryPagination filters={filters} page={page} totalPages={totalPages} />
        </div>
      )}
    </PageContainer>
  );
}
