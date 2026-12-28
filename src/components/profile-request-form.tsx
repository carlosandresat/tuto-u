"use client";

import { useMemo, useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, Loader2 } from "lucide-react";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { MentorBadge, formatSessionPrice } from "@/components/mentor-badge";
import { ModalityBadge } from "@/components/modality-badge";
import { ChoiceButton } from "@/components/session-request/choice-button";
import { SessionDetailsFields } from "@/components/session-request/details-fields";
import { TutorAvatar, TutorRating } from "@/components/session-request/tutor-summary";
import { addNarcissismAchievement, requestIndividualSession } from "@/actions/session-request";
import { APP_TIME_ZONE_LABEL, formatAppClock, formatAppWeekdayDate } from "@/lib/app-time";
import { BOOKING_HORIZON_DAYS } from "@/lib/booking-rules";
import {
  buildSlotDays,
  formatDurationShort,
  pricingThatFits,
  resolveDuration,
} from "@/lib/slot-groups";
import type { SessionModality } from "@/lib/session-modality";
import { RESPONSE_DEADLINE_LABEL } from "@/lib/session-status";
import { SlotSessionRequestSchema, type SlotSessionRequest } from "@/schemas";

/** Días con horarios que se muestran antes de pulsar "Ver más días". */
const INITIAL_DAYS = 4;

interface ProfileRequestFormProps {
  studentId: string;
  tutorId: string;
  name: string;
  image: string | null;
  description: string | null;
  isMentor: boolean;
  rating: number | null;
  reviews: number;
  sessionModality: SessionModality;
  courses: { id: number; course: string; isLeveling: boolean }[];
  pricing: { duration: number; price: number }[];
  /** Horas de inicio libres (ISO UTC) y duraciones que caben, calculadas por el servidor. */
  freeSlots: { start: string; durations: number[] }[];
}

/**
 * Solicitud desde el perfil de un tutor: sus próximos horarios libres como
 * botones; al tocar uno, una hoja inferior pide los detalles y confirma.
 */
export function ProfileRequestForm({
  studentId,
  tutorId,
  name,
  image,
  description,
  isMentor,
  rating,
  reviews,
  sessionModality,
  courses,
  pricing,
  freeSlots,
}: ProfileRequestFormProps) {
  const [isPending, startTransition] = useTransition();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  // Se fija una vez: los días se agrupan siempre desde el mismo "hoy".
  const [now] = useState(() => new Date());

  const form = useForm<SlotSessionRequest>({
    resolver: zodResolver(SlotSessionRequestSchema),
    defaultValues: {
      course: courses.length === 1 ? courses[0].id.toString() : "",
      slot: "",
      tutor: tutorId,
      // Se resuelve al elegir la hora: depende de lo que quepa (openSlot).
      duration: "",
      topic: "",
      place: "",
      isOnline: false,
    },
  });

  const courseValue = form.watch("course");
  const slot = form.watch("slot");
  const duration = form.watch("duration");

  // Solo para mostrar: el servidor vuelve a decidir el precio (resolveSessionPrice).
  const selectedCourse = courses.find((c) => c.id.toString() === courseValue);
  const isFree = isMentor && !!selectedCourse?.isLeveling;
  const pricingAt = (start: string) =>
    pricingThatFits(pricing, freeSlots.find((s) => s.start === start)?.durations ?? []);
  const displayPricing = pricingAt(slot).map((p) => ({ ...p, price: isFree ? 0 : p.price }));
  const selectedPrice = displayPricing.find((p) => p.duration.toString() === duration);

  const daysWithSlots = useMemo(
    () =>
      buildSlotDays(freeSlots, now, BOOKING_HORIZON_DAYS).filter((day) => day.slots.length > 0),
    [freeSlots, now]
  );
  // Sin materias o sin precios no hay solicitud posible: el servidor la rechazaría.
  const canRequest = courses.length > 0 && pricing.length > 0;
  const visibleDays = showAllDays ? daysWithSlots : daysWithSlots.slice(0, INITIAL_DAYS);

  const openSlot = (start: string) => {
    form.setValue("slot", start);
    form.setValue("duration", resolveDuration(pricingAt(start), duration));
    setSheetOpen(true);
  };

  function onSubmit(values: SlotSessionRequest) {
    if (!selectedPrice) return;
    startTransition(async () => {
      if (tutorId === studentId) {
        const res = await addNarcissismAchievement();
        if (res.message !== undefined) {
          toast({ title: "Logro obtenido", description: res.message });
        } else if (res.error_message) {
          toast({ title: "Error", description: res.error_message });
        }
        return;
      }

      const res = await requestIndividualSession({
        studentId,
        tutorId,
        courseId: Number(values.course),
        sessionDateTime: values.slot,
        duration: Number(values.duration),
        price: selectedPrice.price,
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

  return (
    <Form {...form}>
      <div className="flex w-full max-w-2xl flex-col gap-6">
        <div className="flex items-start gap-4 rounded-lg border p-4">
          <TutorAvatar image={image} initials={initialsOf(name)} className="size-16" />
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="flex flex-wrap items-center gap-1.5 text-lg font-semibold">
              {name}
              {isMentor && <MentorBadge />}
            </span>
            <TutorRating rating={rating} reviews={reviews} />
            <ModalityBadge modality={sessionModality} className="self-start" />
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
        </div>

        {isMentor && (
          <p className="text-sm text-muted-foreground">
            Este tutor es mentor: sus tutorías de nivelación son gratuitas.
          </p>
        )}

        <section aria-labelledby="profile-slots" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="profile-slots" className="text-base font-semibold">
              Próximos horarios libres
            </h2>
            <span className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</span>
          </div>
          {!canRequest ? (
            <p className="rounded-md border p-4 text-sm text-muted-foreground">
              {name} todavía no configuró sus materias o precios, así que no puede recibir
              solicitudes.
            </p>
          ) : daysWithSlots.length === 0 ? (
            <p className="rounded-md border p-4 text-sm text-muted-foreground">
              {name} no tiene horarios libres en los próximos {BOOKING_HORIZON_DAYS} días.
            </p>
          ) : (
            <>
              {visibleDays.map((day) => (
                <div key={day.key} className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium first-letter:uppercase">
                    {formatAppWeekdayDate(day.slots[0].start)}
                  </h3>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {day.slots.map((s) => (
                      <ChoiceButton
                        key={s.start}
                        selected={s.start === slot && sheetOpen}
                        onClick={() => openSlot(s.start)}
                        className="font-semibold"
                      >
                        {formatAppClock(s.start)}
                      </ChoiceButton>
                    ))}
                  </div>
                </div>
              ))}
              {daysWithSlots.length > INITIAL_DAYS && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 self-start"
                  onClick={() => setShowAllDays((v) => !v)}
                >
                  {showAllDays ? "Ver menos días" : "Ver más días"}
                </Button>
              )}
            </>
          )}
        </section>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-xl p-5"
        >
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
            <SheetHeader className="text-left">
              <SheetTitle>Confirmar solicitud</SheetTitle>
              <SheetDescription>Revisa los detalles antes de enviarla a {name}.</SheetDescription>
            </SheetHeader>

            {slot && (
              <div className="flex items-center gap-3 rounded-md bg-muted p-3">
                <CalendarDays className="size-5 shrink-0" aria-hidden />
                <div className="flex flex-col">
                  <span className="block font-semibold first-letter:uppercase">
                    {formatAppWeekdayDate(slot)} · {formatAppClock(slot)}
                  </span>
                  <span className="text-sm text-muted-foreground">{APP_TIME_ZONE_LABEL}</span>
                </div>
              </div>
            )}
            <FormField control={form.control} name="slot" render={() => <FormMessage />} />

            <FormField
              control={form.control}
              name="course"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Materia</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger className="h-11 text-base md:text-sm">
                        <SelectValue placeholder="Selecciona una materia" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {courses.map((c) => (
                        <SelectItem key={c.id} value={c.id.toString()}>
                          {c.course}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <SessionDetailsFields
              form={form}
              sessionModality={sessionModality}
              pricing={displayPricing}
            />

            <p className="text-xs text-muted-foreground">
              {name.split(" ")[0]} puede aceptar hasta {RESPONSE_DEADLINE_LABEL} antes de la
              sesión. Te avisaremos por correo cuando responda.
            </p>
            <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={isPending}>
              {isPending && <Loader2 className="animate-spin" aria-hidden />}
              Enviar solicitud
              {selectedPrice &&
                ` · ${formatDurationShort(selectedPrice.duration)} · ${formatSessionPrice(selectedPrice.price)}`}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </Form>
  );
}

function initialsOf(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("");
}
