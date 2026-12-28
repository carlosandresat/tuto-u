import Link from "next/link";
import { Button } from "@/components/ui/button";
import { historyHref } from "@/components/session-history/history-filters";
import type { HistoryFilters } from "@/data/session-history";

export function HistoryPagination({
  filters,
  page,
  totalPages,
}: {
  filters: HistoryFilters;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;

  return (
    <nav aria-label="Páginas del historial" className="flex items-center justify-between gap-2">
      {page > 1 ? (
        <Button asChild variant="outline" size="sm">
          <Link href={historyHref({ ...filters, page: page - 1 })}>Más recientes</Link>
        </Button>
      ) : (
        <span />
      )}
      <p className="text-sm text-muted-foreground">
        Página {page} de {totalPages}
      </p>
      {page < totalPages ? (
        <Button asChild variant="outline" size="sm">
          <Link href={historyHref({ ...filters, page: page + 1 })}>Más antiguas</Link>
        </Button>
      ) : (
        <span />
      )}
    </nav>
  );
}
