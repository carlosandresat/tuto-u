"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatSessionPrice } from "@/components/mentor-badge";
import { DayStrip } from "@/components/session-request/day-strip";
import { PeriodSlots } from "@/components/session-request/period-slots";
import { TutorOptionCard } from "@/components/session-request/tutor-summary";
import { SessionDetailsFields } from "@/components/session-request/details-fields";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { APP_TIME_ZONE_LABEL, formatAppClock } from "@/lib/app-time";
import { BOOKING_HORIZON_DAYS } from "@/lib/booking-rules";
import {
  buildSlotDays,
  formatDurationShort,
  formatTutorCount,
  getTutorsForSlot,
  resolveDuration,
  type CourseSlots,
} from "@/lib/slot-groups";
import { SlotSessionRequestSchema, type SlotSessionRequest } from "@/schemas";

/**
 * Solicitud desde /request: primero la materia, luego un horario entre los que
 * tienen tutores libres y, por último, el tutor y los detalles.
 */
export function IndividualSessionForm({
  courses,
  initialCourseId,
}: {
  courses: { id: number; name: string }[];
  initialCourseId?: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [data, setData] = useState<CourseSlots | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [dayKey, setDayKey] = useState<string | null>(null);

  const form = useForm<SlotSessionRequest>({
    resolver: zodResolver(SlotSessionRequestSchema),
    defaultValues: {
      course: initialCourseId && courses.some((c) => c.id === initialCourseId)
        ? initialCourseId.toString()
        : "",
      slot: "",
      tutor: "",
      duration: "",
      topic: "",
      place: "",
      isOnline: false,
    },
  });

  const course = form.watch("course");
  const slot = form.watch("slot");
  const tutorId = form.watch("tutor");
  const duration = form.watch("duration");

  // Cada cambio de materia trae sus horarios; una respuesta vieja se descarta.
  useEffect(() => {
    if (!course) return;
    let ignore = false;
    setIsLoading(true);
    setData(null);
    getCourseSlots(Number(course))
      .then((result) => {
        if (ignore) return;
        const now = new Date();
        const days = buildSlotDays(result.slots, now, BOOKING_HORIZON_DAYS);
        setData(result);
        setLoadedAt(now);
        setDayKey(days.find((d) => d.slots.length > 0)?.key ?? null);
      })
      .catch(() => {
        if (ignore) return;
        toast({
          title: "Error",
          description: "No se pudieron cargar los horarios disponibles.",
          variant: "destructive",
        });
      })
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [course]);

  const days = useMemo(
    () => (data && loadedAt ? buildSlotDays(data.slots, loadedAt, BOOKING_HORIZON_DAYS) : []),
    [data, loadedAt]
  );
  const selectedDay = days.find((d) => d.key === dayKey) ?? null;
  const selectedSlot = data?.slots.find((s) => s.start === slot) ?? null;
  // Cada tutor trae solo los precios de las duraciones que caben a esta hora.
  const freeTutors = data && selectedSlot ? getTutorsForSlot(data.tutors, selectedSlot) : [];
  const selectedTutor = freeTutors.find((t) => t.id === tutorId) ?? null;
  const selectedPrice = selectedTutor?.pricing.find((p) => p.duration.toString() === duration);

  const pickCourse = (value: string) => {
    form.setValue("course", value);
    form.setValue("slot", "");
    form.setValue("tutor", "");
    form.setValue("duration", "");
  };
  const pickDay = (key: string) => {
    setDayKey(key);
    form.setValue("slot", "");
    form.setValue("tutor", "");
    form.setValue("duration", "");
  };
  const pickSlot = (start: string) => {
    form.setValue("slot", start, { shouldValidate: true });
    // Si el tutor elegido sigue libre a esta hora, se conserva; la duración, solo si cabe.
    const newSlot = data?.slots.find((s) => s.start === start);
    const tutor =
      data && newSlot && getTutorsForSlot(data.tutors, newSlot).find((t) => t.id === tutorId);
    if (!tutor) form.setValue("tutor", "");
    form.setValue("duration", tutor ? resolveDuration(tutor.pricing, duration) : "");
  };
  const pickTutor = (id: string) => {
    form.setValue("tutor", id, { shouldValidate: true });
    const tutor = freeTutors.find((t) => t.id === id);
    form.setValue("duration", tutor ? resolveDuration(tutor.pricing, duration) : "");
  };

  function onSubmit(values: SlotSessionRequest) {
    if (!selectedTutor || !selectedPrice) return;
    startTransition(async () => {
      const res = await requestIndividualSession({
        studentId: "",
        tutorId: selectedTutor.id,
        courseId: Number(values.course),
        sessionDateTime: values.slot,
        duration: Number(values.duration),
        price: Number(selectedPrice.price),
        place: values.isOnline ? "Virtual" : values.place?.trim() || "A disposición del tutor",
        online: values.isOnline,
        topic: values.topic,
      });
      // Si todo sale bien, el servidor redirige a la confirmación.
      const errorMessage = res?.error_message ?? res?.error;
      if (errorMessage) {
        toast({ title: "No se envió la solicitud", description: errorMessage, variant: "destructive" });
      }
    });
  }

  const summary =
    selectedSlot && selectedTutor && selectedDay
      ? `${selectedDay.label} ${selectedDay.dayOfMonth} · ${formatAppClock(selectedSlot.start)} · ${selectedTutor.name}`
      : "Elige un horario y un tutor";

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex w-full max-w-2xl flex-col gap-8">
        <FormField
          control={form.control}
          name="course"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-base font-semibold">1. Materia</FormLabel>
              <Select onValueChange={pickCourse} value={field.value}>
                <FormControl>
                  <SelectTrigger className="h-11 text-base md:text-sm">
                    <SelectValue placeholder="Selecciona tu materia" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {courses.map((c) => (
                    <SelectItem key={c.id} value={c.id.toString()}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        {course && (
          <section aria-labelledby="request-when" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="request-when" className="text-base font-semibold">
                2. Día y hora
              </h2>
              <span className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</span>
            </div>
            {isLoading ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Buscando horarios libres…
              </p>
            ) : data && data.slots.length === 0 ? (
              <p className="rounded-md border p-4 text-sm text-muted-foreground">
                Ningún tutor de esta materia tiene horarios libres en los próximos{" "}
                {BOOKING_HORIZON_DAYS} días. Prueba con otra materia o vuelve más tarde.
              </p>
            ) : (
              <>
                <DayStrip
                  days={days}
                  selectedKey={dayKey}
                  onSelect={pickDay}
                  caption={(day) =>
                    day.slots.length === 0 ? "Sin horarios" : `${day.slots.length} libres`
                  }
                />
                {selectedDay && (
                  <PeriodSlots
                    slots={selectedDay.slots}
                    selected={slot}
                    onSelect={pickSlot}
                    caption={(s) => formatTutorCount(s.tutors.length)}
                  />
                )}
                <FormField control={form.control} name="slot" render={() => <FormMessage />} />
              </>
            )}
          </section>
        )}

        {selectedSlot && (
          <section aria-labelledby="request-tutor" className="flex flex-col gap-3">
            <h2 id="request-tutor" className="text-base font-semibold">
              3. Tutores libres a las {formatAppClock(selectedSlot.start)}
            </h2>
            {freeTutors.map((tutor) => (
              <TutorOptionCard
                key={tutor.id}
                tutor={tutor}
                selected={tutor.id === tutorId}
                onSelect={() => pickTutor(tutor.id)}
              />
            ))}
          </section>
        )}

        {selectedTutor && (
          <section aria-labelledby="request-details" className="flex flex-col gap-3">
            <h2 id="request-details" className="text-base font-semibold">
              4. Detalles
            </h2>
            <SessionDetailsFields
              form={form}
              sessionModality={selectedTutor.sessionModality}
              pricing={selectedTutor.pricing}
            />
          </section>
        )}

        <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t bg-background px-4 pb-4 pt-3 md:mx-0 md:rounded-lg md:border md:px-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-muted-foreground">{summary}</span>
            {selectedPrice && (
              <span className="whitespace-nowrap text-lg font-bold">
                {formatDurationShort(selectedPrice.duration)} · {formatSessionPrice(selectedPrice.price)}
              </span>
            )}
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-12 w-full text-base"
            disabled={!selectedTutor || isPending}
          >
            {isPending && <Loader2 className="animate-spin" aria-hidden />}
            Solicitar tutoría
          </Button>
        </div>
      </form>
    </Form>
  );
}
