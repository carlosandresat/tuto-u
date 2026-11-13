"use client";

import { Button } from "@/components/ui/button";

import { Form, FormControl, FormField, FormItem } from "@/components/ui/form";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTransition, useEffect } from "react";
import { z } from "zod";
import { toast } from "@/components/ui/use-toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { UserAvailabilitySchema } from "@/schemas";
import { updateUserAvailability } from "@/actions/user-configuration";
import {
  APP_TIME_ZONE_LABEL,
  appSlotToUtcSlot,
  utcSlotToAppSlot,
  type WeeklySlot,
} from "@/lib/app-time";

type AvailabilityFormValues = z.infer<typeof UserAvailabilitySchema>;

/** Días en el orden en que se muestran; `dayOfWeek` es 0 = domingo. */
const DAYS: { key: keyof AvailabilityFormValues; label: string; dayOfWeek: number }[] = [
  { key: "mondayAvailability", label: "Lunes", dayOfWeek: 1 },
  { key: "tuesdayAvailability", label: "Martes", dayOfWeek: 2 },
  { key: "wednesdayAvailability", label: "Miércoles", dayOfWeek: 3 },
  { key: "thursdayAvailability", label: "Jueves", dayOfWeek: 4 },
  { key: "fridayAvailability", label: "Viernes", dayOfWeek: 5 },
  { key: "saturdayAvailability", label: "Sábado", dayOfWeek: 6 },
  { key: "sundayAvailability", label: "Domingo", dayOfWeek: 0 },
];

const emptyValues = (): AvailabilityFormValues => ({
  mondayAvailability: [],
  tuesdayAvailability: [],
  wednesdayAvailability: [],
  thursdayAvailability: [],
  fridayAvailability: [],
  saturdayAvailability: [],
  sundayAvailability: [],
});

/** Bloques UTC guardados → horas de Ecuador por día, para el formulario. */
export function availabilityToFormValues(slots: WeeklySlot[]): AvailabilityFormValues {
  const values = emptyValues();
  for (const slot of slots) {
    const { dayOfWeek, timeSlot } = utcSlotToAppSlot(slot);
    const day = DAYS.find((d) => d.dayOfWeek === dayOfWeek);
    if (day) values[day.key].push(timeSlot.toString());
  }
  return values;
}

/** Horas de Ecuador por día → bloques UTC para guardar. */
export function formValuesToAvailability(values: AvailabilityFormValues): WeeklySlot[] {
  return DAYS.flatMap(({ key, dayOfWeek }) =>
    (values[key] ?? []).map((hour) => appSlotToUtcSlot({ dayOfWeek, timeSlot: Number(hour) }))
  );
}

/** "8am", "12pm", "10pm"… */
export function formatHourLabel(hour: number): string {
  const suffix = hour < 12 ? "am" : "pm";
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour}${suffix}`;
}

export function ProfileAvailabilityForm({
  timeOptions,
  initialAvailability,
}: {
  timeOptions: string[];
  initialAvailability: WeeklySlot[];
}) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<AvailabilityFormValues>({
    resolver: zodResolver(UserAvailabilitySchema),
    defaultValues: emptyValues(),
  });

  useEffect(() => {
    form.reset(availabilityToFormValues(initialAvailability));
  }, [initialAvailability, form]);

  function onSubmit(data: AvailabilityFormValues) {
    startTransition(async () => {
      const result = await updateUserAvailability(formValuesToAvailability(data));
      if ("error" in result) {
        toast({ variant: "destructive", title: result.error });
        return;
      }
      toast({
        title: "¡Se han actualizado tu horario disponible!",
      });
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="w-full flex flex-col gap-6">
        <p className="text-sm text-muted-foreground">{APP_TIME_ZONE_LABEL}</p>
        {DAYS.map((day) => (
          <div key={day.key} className="flex flex-col gap-6">
            <h3 className="scroll-m-20 text-xl font-semibold tracking-tight">
              {day.label}
            </h3>
            <FormField
              control={form.control}
              name={day.key}
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <ToggleGroup
                      type="multiple"
                      variant="outline"
                      value={field.value}
                      onValueChange={field.onChange}
                      className="grid-cols-3 md:grid-cols-3"
                    >
                      {timeOptions.map((hour) => {
                        const label = formatHourLabel(Number(hour));
                        return (
                          <ToggleGroupItem
                            value={hour}
                            key={hour}
                            aria-label={`${day.label} ${label}`}
                          >
                            {label}
                          </ToggleGroupItem>
                        );
                      })}
                    </ToggleGroup>
                  </FormControl>
                </FormItem>
              )}
            />
          </div>
        ))}

        <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
          Guardar
        </Button>
      </form>
    </Form>
  );
}
