"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { publishOpenSession } from "@/actions/open-sessions";
import { ModalityBadge } from "@/components/modality-badge";
import { ChoiceButton } from "@/components/session-request/choice-button";
import { DayStrip } from "@/components/session-request/day-strip";
import { PeriodSlots } from "@/components/session-request/period-slots";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";
import type { PublishOptions } from "@/data/open-sessions";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import {
  JOIN_DEADLINE_HOURS,
  MAX_CAPACITY,
  MIN_CAPACITY,
  OPEN_SESSION_DURATIONS,
} from "@/lib/open-session-rules";
import { SESSION_MODALITY_LABELS, forcedOnlineValue } from "@/lib/session-modality";
import { formatDurationShort, type SlotDay } from "@/lib/slot-groups";
import { PublishOpenSessionFormSchema, type PublishOpenSessionForm } from "@/schemas/open-sessions";

const inputClass = "h-11 text-base md:text-sm";

/** Publica una tutoría abierta. `days` llega del servidor: solo horas que se pueden elegir. */
export function PublishForm({
  courses,
  sessionModality,
  days,
}: PublishOptions & { days: SlotDay<{ start: string }>[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dayKey, setDayKey] = useState(() => days.find((day) => day.slots.length > 0)?.key ?? null);

  const forcedOnline = forcedOnlineValue(sessionModality);
  const onlyCourse = courses.length === 1 ? courses[0] : null;
  const form = useForm<PublishOpenSessionForm>({
    // `raw`: el formulario sigue con sus textos; se convierten al enviar.
    resolver: zodResolver(PublishOpenSessionFormSchema, undefined, { raw: true }),
    defaultValues: {
      courseId: onlyCourse?.id.toString() ?? "",
      startsAt: "",
      duration: "60",
      price: onlyCourse?.isFree ? "0" : "",
      capacity: "",
      topic: "",
      online: forcedOnline ?? false,
      place: "",
      meetingUrl: "",
    },
  });

  const online = form.watch("online");
  const capacity = Number(form.watch("capacity"));
  const courseId = form.watch("courseId");
  const isFree = courses.find((course) => course.id.toString() === courseId)?.isFree ?? false;
  const selectedDay = days.find((day) => day.key === dayKey) ?? null;
  const hasErrors = Object.keys(form.formState.errors).length > 0;

  function pickCourse(value: string) {
    const willBeFree = courses.find((course) => course.id.toString() === value)?.isFree ?? false;
    // Un 0 puesto por la regla de mentores no debe quedarse al cambiar a una materia con precio.
    if (willBeFree !== isFree) {
      form.setValue("price", willBeFree ? "0" : "");
      form.clearErrors("price");
    }
    form.setValue("courseId", value, { shouldValidate: form.formState.isSubmitted });
  }

  function pickDay(key: string) {
    setDayKey(key);
    form.setValue("startsAt", "");
  }

  function onSubmit(values: PublishOpenSessionForm) {
    startTransition(async () => {
      // Si la petición falla, el formulario conserva lo escrito.
      const result = await publishOpenSession(PublishOpenSessionFormSchema.parse(values)).catch(
        () => ({ error: "No pudimos completar la acción. Revisa tu conexión e inténtalo de nuevo." })
      );
      if ("error" in result) {
        toast({ variant: "destructive", title: "No se publicó", description: result.error });
        return;
      }
      // Más tiempo del habitual: puede avisar de solicitudes que se cruzan.
      toast({ title: "Tutoría publicada", description: result.success, duration: 12_000 });
      router.push("/home#tutorias-abiertas");
    });
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
        className="flex w-full max-w-2xl flex-col gap-8"
      >
        <section aria-labelledby="publish-what" className="flex flex-col gap-4">
          <h2 id="publish-what" className="text-lg font-semibold">
            1. Materia y tema
          </h2>
          <FormField
            control={form.control}
            name="courseId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Materia</FormLabel>
                <Select onValueChange={pickCourse} value={field.value}>
                  <FormControl>
                    <SelectTrigger ref={field.ref} className={inputClass}>
                      <SelectValue placeholder="Elige una de las materias que das" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {courses.map((course) => (
                      <SelectItem key={course.id} value={course.id.toString()}>
                        {course.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="topic"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Tema</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={100}
                    placeholder="Ej.: repaso para el primer parcial"
                    className={inputClass}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </section>

        <section aria-labelledby="publish-when" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="publish-when" className="text-lg font-semibold">
              2. Día y hora
            </h2>
            <span className="text-xs text-muted-foreground">{APP_TIME_ZONE_LABEL}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Puede ser fuera de tu horario semanal. La inscripción cierra {JOIN_DEADLINE_HOURS} horas
            antes.
          </p>
          <DayStrip
            days={days}
            selectedKey={dayKey}
            onSelect={pickDay}
            caption={(day) => (day.slots.length === 0 ? "No disponible" : "")}
          />
          <FormField
            control={form.control}
            name="startsAt"
            render={({ field }) => (
              <FormItem>
                {selectedDay && (
                  <PeriodSlots
                    slots={selectedDay.slots}
                    selected={field.value}
                    onSelect={(start) =>
                      form.setValue("startsAt", start, {
                        shouldValidate: form.formState.isSubmitted,
                      })
                    }
                  />
                )}
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="duration"
            render={({ field }) => (
              <FormItem>
                <p className="text-sm font-medium">Duración</p>
                <div role="group" aria-label="Duración" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {OPEN_SESSION_DURATIONS.map((minutes) => (
                    <ChoiceButton
                      key={minutes}
                      selected={field.value === minutes.toString()}
                      onClick={() => field.onChange(minutes.toString())}
                    >
                      {formatDurationShort(minutes)}
                    </ChoiceButton>
                  ))}
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
        </section>

        <section aria-labelledby="publish-where" className="flex flex-col gap-4">
          <h2 id="publish-where" className="text-lg font-semibold">
            3. Lugar y cupo
          </h2>
          {forcedOnline === null ? (
            <FormField
              control={form.control}
              name="online"
              render={({ field }) => (
                <div role="group" aria-label="Modalidad" className="grid grid-cols-2 gap-2">
                  <ChoiceButton selected={!field.value} onClick={() => field.onChange(false)}>
                    Presencial
                  </ChoiceButton>
                  <ChoiceButton selected={field.value} onClick={() => field.onChange(true)}>
                    Online
                  </ChoiceButton>
                </div>
              )}
            />
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <ModalityBadge modality={sessionModality} />
              En tu perfil elegiste «{SESSION_MODALITY_LABELS[sessionModality]}».
            </p>
          )}
          {online ? (
            <FormField
              control={form.control}
              name="meetingUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Enlace de la videollamada</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="url"
                      inputMode="url"
                      placeholder="https://meet.google.com/…"
                      className={inputClass}
                    />
                  </FormControl>
                  <FormDescription>Solo lo ven los inscritos.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : (
            <FormField
              control={form.control}
              name="place"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Lugar</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      maxLength={100}
                      placeholder="Ej.: biblioteca, segundo piso, sala 3"
                      className={inputClass}
                    />
                  </FormControl>
                  <FormDescription>Lo ve cualquier persona con cuenta en Tuto-U.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          <FormField
            control={form.control}
            name="capacity"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Cupo (personas)</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    inputMode="numeric"
                    placeholder={`De ${MIN_CAPACITY} a ${MAX_CAPACITY}`}
                    className={`${inputClass} max-w-40`}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {!online && (
            <p className="rounded-md border border-yellow-500/60 p-3 text-sm">
              <strong>Comprueba el aforo.</strong> Asegúrate de que el lugar tenga espacio para{" "}
              {capacity >= MIN_CAPACITY && capacity <= MAX_CAPACITY
                ? `${capacity} personas`
                : "todas las personas del cupo"}{" "}
              y para ti, y de que puedas usarlo a esa hora. Tuto-U no lo reserva.
            </p>
          )}
        </section>

        <section aria-labelledby="publish-price" className="flex flex-col gap-4">
          <h2 id="publish-price" className="text-lg font-semibold">
            4. Precio por persona
          </h2>
          {isFree ? (
            <p className="text-sm">
              <strong>Gratis.</strong> Eres mentor, y los mentores no cobran en nivelación.
            </p>
          ) : (
            <FormField
              control={form.control}
              name="price"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Dólares que paga cada persona</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      inputMode="decimal"
                      placeholder="Ej.: 2.50"
                      className={`${inputClass} max-w-40`}
                    />
                  </FormControl>
                  <FormDescription>Si es gratis, escribe 0.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
        </section>

        <div className="flex flex-col gap-4 border-t pt-6">
          <p className="rounded-md border p-3 text-sm">
            <strong>Quien se una verá tu contacto al instante:</strong> tu nombre, tu correo y tu
            WhatsApp, si lo tienes en tu perfil. No tendrás que aceptar a nadie. Tú verás el
            contacto de cada inscrito.
          </p>
          {hasErrors && (
            <p role="alert" className="text-sm font-medium text-destructive">
              Revisa los campos marcados.
            </p>
          )}
          <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={isPending}>
            {isPending && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />}
            Publicar tutoría
          </Button>
        </div>
      </form>
    </Form>
  );
}
