import { ChoiceButton } from "@/components/session-request/choice-button";
import type { SlotDay } from "@/lib/slot-groups";

/**
 * Tira horizontal con los próximos días. Los días sin horarios libres se
 * muestran desactivados para que se vea que no hay nada, en vez de ocultarlos.
 */
export function DayStrip<T extends { start: string }>({
  days,
  selectedKey,
  onSelect,
  caption,
}: {
  days: SlotDay<T>[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  /** Texto pequeño bajo el número del día ("3 libres", "Sin horarios"). */
  caption: (day: SlotDay<T>) => string;
}) {
  return (
    <div
      role="group"
      aria-label="Día"
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0"
    >
      {days.map((day) => (
        <ChoiceButton
          key={day.key}
          selected={day.key === selectedKey}
          disabled={day.slots.length === 0}
          onClick={() => onSelect(day.key)}
          className="flex h-20 w-16 shrink-0 flex-col items-center justify-center gap-0.5"
        >
          <span className="text-xs">{day.label}</span>
          <span className="text-xl font-semibold leading-none">{day.dayOfMonth}</span>
          <span className="text-[11px]">{caption(day)}</span>
        </ChoiceButton>
      ))}
    </div>
  );
}
