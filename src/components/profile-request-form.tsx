"use client";

import { toast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import { Checkbox } from "@/components/ui/checkbox";

import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ProfileSessionRequestSchema } from "@/schemas";
import { useEffect, useState, useTransition } from "react";
import { addNarcissismAchievement, requestIndividualSession } from "@/actions/session-request";
import { MentorBadge, formatSessionPrice } from "@/components/mentor-badge";
import { ModalityBadge } from "@/components/modality-badge";
import {
  forcedOnlineValue,
  modalityMismatchMessage,
  type SessionModality,
} from "@/lib/session-modality";
import {
  APP_TIME_ZONE_LABEL,
  appDateTimeToUtc,
  getAppDayOfWeek,
  getAppHour,
  utcSlotToAppSlot,
} from "@/lib/app-time";

interface FormData {
  studentId: string;
  tutorId: string;
  isMentor: boolean;
  courses: { id: number; course: string; isLeveling: boolean }[];
  availability: { dayOfWeek: number; timeSlot: number }[];
  pricing: { duration: number; price: number }[];
  sessionModality: SessionModality;
}

export function ProfileRequestForm({
  studentId,
  tutorId,
  isMentor,
  courses,
  availability,
  pricing,
  sessionModality,
}: FormData) {
  const [isPending, startTransition] = useTransition();
  const [availableTimes, setAvailableTimes] = useState<number[] | undefined>();

  function formatDuration(duration: number) {
    const hours = Math.floor(duration / 60);
    const minutes = duration % 60;
    if (hours === 0) {
      return `${minutes} minutos`;
    }
    if (minutes === 0) {
      // Return just the hours if there are no extra minutes
      return `${hours} hora${hours > 1 ? "s" : ""}`;
    } else {
      // Convert the minutes to a decimal fraction
      const decimal = minutes / 60;
      return `${hours + decimal} horas`; // Adds the decimal to hours
    }
  }

  // Con ONLINE o IN_PERSON el tutor fija la modalidad; con BOTH elige el estudiante.
  // El servidor vuelve a comprobarla (requestIndividualSession).
  const forcedOnline = forcedOnlineValue(sessionModality);
  const modalityNotice = modalityMismatchMessage(sessionModality);

  const form = useForm<z.infer<typeof ProfileSessionRequestSchema>>({
    resolver: zodResolver(ProfileSessionRequestSchema),
    defaultValues: {
      place: "",
      isOnline: forcedOnline ?? false,
    },
  });

  useEffect(() => {
    if (forcedOnline !== null) {
      form.setValue("isOnline", forcedOnline);
    }
  }, [forcedOnline, form]);

  // Solo para mostrar: el servidor vuelve a decidir el precio (resolveSessionPrice).
  const selectedCourse = courses.find((c) => c.id.toString() === form.watch("course"));
  const isFree = isMentor && !!selectedCourse?.isLeveling;
  const displayPrice = (price: number) => formatSessionPrice(isFree ? 0 : price);

  // Horas de inicio que cubre la disponibilidad, como "día-hora" en hora de
  // Ecuador. Cada fila UTC es un bloque de 2 h: cubre su hora y la siguiente,
  // la misma regla que aplica el servidor (isSlotDeclared).
  const coveredAppHours = new Set(
    availability.flatMap((slot) =>
      [0, 1].map((offset) => {
        const app = utcSlotToAppSlot({
          dayOfWeek: (slot.dayOfWeek + Math.floor((slot.timeSlot + offset) / 24)) % 7,
          timeSlot: (slot.timeSlot + offset) % 24,
        });
        return `${app.dayOfWeek}-${app.timeSlot}`;
      })
    )
  );

  /** Horas (0–23, Ecuador) en que se puede empezar el día elegido del calendario. */
  const availableHoursOn = (date: Date) =>
    Array.from({ length: 24 }, (_, hour) => appDateTimeToUtc(date, hour)).flatMap((at) =>
      coveredAppHours.has(`${getAppDayOfWeek(at)}-${getAppHour(at)}`) ? [getAppHour(at)] : []
    );

  function onSubmit(data: z.infer<typeof ProfileSessionRequestSchema>) {
    startTransition(async () => {
      const price = pricing.find((p) => p.duration === Number(data.duration))?.price;
      // `=== undefined`, no `!price`: 0 es un precio válido (sesión gratuita).
      if (price === undefined) {
        toast({
          title: "Error",
          description: "No se pudo encontrar el precio para la duración seleccionada",
          variant: "destructive",
        });
        return;
      }
      // La hora elegida es de Ecuador, no del navegador.
      const [hours, minutes] = data.time.split(":").map(Number);
      const datetime = appDateTimeToUtc(data.date, hours, minutes);
      const formattedData = {
        studentId,
        tutorId,
        courseId: parseInt(data.course),
        sessionDateTime: datetime.toISOString(),
        duration: parseInt(data.duration),
        price,
        place: data.isOnline
          ? "Virtual"
          : data.place !== undefined && data.place !== ""
          ? data.place
          : "A disposición del tutor",
        online: data.isOnline,
        topic: data.topic,
      };

      if (tutorId === studentId) {
        const res = await addNarcissismAchievement();
        if (res.message !== undefined) {
          toast({
            title: "WTF",
            description: res.message,
          });
        } else if (res.error_message) {
          toast({ title: "Error", description: res.error_message });
        }
      } else {
        const res = await requestIndividualSession(formattedData);
        // `error`: sin sesión activa; `error_message`: validación o reglas del servidor.
        const errorMessage = res?.error_message ?? res?.error;
        if (errorMessage) {
          toast({
            title: "Error",
            description: errorMessage,
          });
        }
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-8">
        {isMentor && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground">
            <MentorBadge />
            Este tutor es mentor: sus tutorías de nivelación son gratuitas.
          </div>
        )}
        {modalityNotice && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground">
            <ModalityBadge modality={sessionModality} />
            {modalityNotice}.
          </div>
        )}
        <FormField
          control={form.control}
          name="course"
          render={({ field, formState }) => (
            <FormItem className="flex flex-col">
              <FormLabel>Curso</FormLabel>
              <FormControl>
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona una asignatura" />
                  </SelectTrigger>
                  <SelectContent>
                    {courses
                      .sort((a, b) => a.course.localeCompare(b.course))
                      .map((row) => (
                        <SelectItem
                          value={row.id.toString()}
                          key={row.id.toString()}
                        >
                          {row.course}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex gap-6 flex-col md:flex-row">
          <FormField
            control={form.control}
            name="date"
            render={({ field }) => (
              <FormItem className="flex flex-col w-full">
                <FormLabel>Fecha</FormLabel>
                <Popover>
                  <PopoverTrigger asChild>
                    <FormControl>
                      <Button
                        variant={"outline"}
                        className={cn(
                          "w-full pl-3 text-left font-normal",
                          !field.value && "text-muted-foreground"
                        )}
                      >
                        {field.value ? (
                          format(field.value, "dd/MM/y")
                        ) : (
                          <span>Escoge una fecha</span>
                        )}
                        <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                      </Button>
                    </FormControl>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={field.value}
                      onSelect={async (e) => {
                        field.onChange(e);
                        form.setValue("time", "");
                        setAvailableTimes(e ? availableHoursOn(e) : undefined);
                      }}
                      disabled={(date) => {
                        const yesterday = new Date();
                        yesterday.setDate(yesterday.getDate() - 1);
                        return date < yesterday;
                      }}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="time"
            render={({ field }) => (
              <FormItem className="flex flex-col w-full">
                <FormLabel>Hora</FormLabel>
                <FormControl>
                  <Select
                    onValueChange={async (e) => {
                      field.onChange(e);
                    }}
                    value={field.value}
                    disabled={
                      !form.watch("date") || availableTimes?.length === 0
                    }
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          availableTimes?.length === 0
                            ? "No hay horario disponible este día"
                            : "Selecciona una hora"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTimes?.map((time) => (
                        <SelectItem
                          value={time.toString().padStart(2, "0") + ":00"}
                          key={time}
                        >
                          {time.toString().padStart(2, "0") + ":00"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormDescription>{APP_TIME_ZONE_LABEL}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div className="flex gap-6 flex-col items-center md:flex-row">
          <FormField
            control={form.control}
            name="duration"
            render={({ field }) => (
              <FormItem className="flex flex-col w-full">
                <FormLabel>Duración</FormLabel>
                <FormControl>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona una duración" />
                    </SelectTrigger>
                    <SelectContent>
                      {pricing.map((row) => (
                        <SelectItem value={row.duration.toString()} key={row.duration}>
                          {formatDuration(row.duration)} · {displayPrice(row.price)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="isOnline"
            render={({ field }) => (
              <FormItem className="flex flex-row items-start gap-3 rounded-md border p-4 w-full">
                {/* `disabled` solo en el Checkbox, no en el campo de RHF: así
                    el valor fijado por la modalidad se sigue enviando. */}
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={forcedOnline !== null}
                  ></Checkbox>
                </FormControl>
                <div className="space-y-1 leading-none">
                  <FormLabel>Online</FormLabel>
                  <FormDescription>
                    Si seleccionas esta opción, el tutor te enviará un enlace de
                    Zoom para la tutoría.
                  </FormDescription>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="topic"
          render={({ field }) => (
            <FormItem className="flex flex-col">
              <FormLabel>Tema</FormLabel>
              <FormControl>
                <Textarea {...field} placeholder="Detalla tu tema de interés" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="place"
          render={({ field }) => (
            <FormItem
              className={cn(
                "flex flex-col",
                form.watch("isOnline") && "invisible"
              )}
            >
              <FormLabel>Lugar</FormLabel>
              <FormControl>
                <Textarea
                  {...field}
                  placeholder="Segundo piso de la biblioteca, sala de estudios 3, departamento G-201, etc."
                  disabled={form.watch("isOnline")}
                />
              </FormControl>
              <FormDescription>
                Si no tienes un lugar específico, puedes dejar este campo en
                blanco y el tutor responderá con una sugerencia.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button className="w-full md:w-max" type="submit" disabled={isPending}>
          Solicitar tutoría
        </Button>
      </form>
    </Form>
  );
}
