import { Badge } from "@/components/ui/badge";
import { APP_TIME_ZONE_LABEL, type WeeklySlot } from "@/lib/app-time";
import { formatHourRange, getWeeklyRanges } from "@/lib/hour-ranges";

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/**
 * Horario semanal del tutor en hora de Ecuador, con las horas seguidas unidas en
 * franjas. La disponibilidad llega en UTC y se convierte con un desfase fijo, así
 * que no depende del huso del navegador y se puede calcular en el render
 * (servidor y cliente coinciden).
 */
export function ClientAvailabilitySchedule({ availability }: { availability: WeeklySlot[] }) {
  return (
    <>
      <p className="col-span-full text-sm text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
      {getWeeklyRanges(availability).map(({ dayOfWeek, ranges }) => (
        <div key={dayOfWeek} className="flex flex-col gap-2">
          <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">
            {DAY_NAMES[dayOfWeek]}
          </h4>
          <div className="flex flex-wrap gap-4">
            {ranges.map((range) => (
              <Badge key={range.from}>{formatHourRange(range)}</Badge>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
