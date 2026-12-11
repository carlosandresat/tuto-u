import { ChoiceButton } from "@/components/session-request/choice-button";
import { formatAppClock } from "@/lib/app-time";
import { groupSlotsByPeriod } from "@/lib/slot-groups";

/** Horas de un día repartidas en mañana, tarde y noche. */
export function PeriodSlots<T extends { start: string }>({
  slots,
  selected,
  onSelect,
  caption,
}: {
  slots: T[];
  selected: string | null;
  onSelect: (start: string) => void;
  caption?: (slot: T) => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {groupSlotsByPeriod(slots).map((group) => (
        <div key={group.period} role="group" aria-label={group.period} className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">{group.period}</span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {group.slots.map((slot) => (
              <ChoiceButton
                key={slot.start}
                selected={slot.start === selected}
                onClick={() => onSelect(slot.start)}
                className="flex min-h-14 flex-col items-center justify-center gap-0.5"
              >
                <span className="text-base font-semibold">{formatAppClock(slot.start)}</span>
                {caption && <span className="text-[11px]">{caption(slot)}</span>}
              </ChoiceButton>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
