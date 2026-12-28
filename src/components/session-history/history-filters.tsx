import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  HISTORY_RESULTS,
  type HistoryFilters as Filters,
  type HistoryResult,
  type HistoryRole,
} from "@/data/session-history";
import { SESSION_STATS_LABELS } from "@/lib/session-status";

const ROLE_OPTIONS: { value: HistoryRole | null; label: string }[] = [
  { value: null, label: "Todas" },
  { value: "student", label: "Como estudiante" },
  { value: "tutor", label: "Como tutor" },
];

const RESULT_OPTIONS: { value: HistoryResult | null; label: string }[] = [
  { value: null, label: "Todas" },
  ...HISTORY_RESULTS.map((value) => ({ value, label: SESSION_STATS_LABELS[value] })),
];

/** Dirección del historial con estos filtros; los valores por defecto no se escriben. */
export function historyHref({ role, result, page }: Filters): string {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (result) params.set("result", result);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/home/history?${query}` : "/home/history";
}

function FilterRow({
  label,
  options,
}: {
  label: string;
  options: { label: string; href: string; selected: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      <p className="text-sm font-medium">{label}</p>
      <ul className="flex flex-wrap gap-2">
        {options.map((option) => (
          <li key={option.href}>
            <Button asChild size="sm" variant={option.selected ? "default" : "outline"}>
              <Link href={option.href} aria-current={option.selected ? "true" : undefined}>
                {option.label}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Filtros por papel y por resultado. Son enlaces: cambiar uno vuelve a la primera página. */
export function HistoryFilters({ filters }: { filters: Filters }) {
  return (
    <div className="flex w-full flex-col gap-4">
      <FilterRow
        label="Tu papel"
        options={ROLE_OPTIONS.map(({ value, label }) => ({
          label,
          href: historyHref({ ...filters, role: value, page: 1 }),
          selected: filters.role === value,
        }))}
      />
      <FilterRow
        label="Resultado"
        options={RESULT_OPTIONS.map(({ value, label }) => ({
          label,
          href: historyHref({ ...filters, result: value, page: 1 }),
          selected: filters.result === value,
        }))}
      />
    </div>
  );
}
