import { Badge } from "@/components/ui/badge";
import { APP_TIME_ZONE_LABEL, utcSlotToAppSlot, type WeeklySlot } from "@/lib/app-time";

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** 0 → "12 AM", 13 → "1 PM". */
const formatHour = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;

/**
 * Horario semanal del tutor en hora de Ecuador. La disponibilidad llega en UTC
 * y se convierte con un desfase fijo, así que no depende del huso del
 * navegador y se puede calcular en el render (servidor y cliente coinciden).
 */
export function ClientAvailabilitySchedule({ availability }: { availability: WeeklySlot[] }) {
  const grouped: Record<number, number[]> = {};

  availability.forEach((slot) => {
    const { dayOfWeek, timeSlot } = utcSlotToAppSlot(slot);
    grouped[dayOfWeek] ??= [];
    if (!grouped[dayOfWeek].includes(timeSlot)) grouped[dayOfWeek].push(timeSlot);
  });

  const schedule = Object.entries(grouped)
    .map(([dayOfWeekStr, hours]) => ({
      dayOfWeek: Number(dayOfWeekStr),
      day: DAY_NAMES[Number(dayOfWeekStr)],
      hours: hours.sort((a, b) => a - b),
    }))
    // La semana empieza el lunes: el domingo va al final.
    .sort((a, b) => (a.dayOfWeek || 7) - (b.dayOfWeek || 7));

  return (
    <>
      <p className="col-span-full text-sm text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
      {schedule.map((data) => (
        <div key={data.dayOfWeek} className="flex flex-col gap-2">
          <h4 className="scroll-m-20 text-xl font-semibold tracking-tight">{data.day}</h4>
          <div className="flex flex-wrap gap-4">
            {data.hours.map((hour) => (
              <Badge key={hour}>{formatHour(hour)}</Badge>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
