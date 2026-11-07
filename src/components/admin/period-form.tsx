"use client";

import { useForm } from "react-hook-form";
import { useState, useTransition } from "react";
import { z } from "zod";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AcademicPeriodSchema } from "@/schemas";
import { createAcademicPeriod } from "@/actions/academic-periods";
import { formatPeriodDay } from "@/lib/academic-period";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { FormError } from "@/components/form-error";
import { FormSuccess } from "@/components/form-success";

// El formulario trabaja con días de calendario ("YYYY-MM-DD"), no con instantes.
// El Calendar entrega la medianoche LOCAL del día que se tocó; leer sus
// componentes locales (date-fns `format`) devuelve exactamente ese día.
function toCalendarDay(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function fromCalendarDay(day: string): Date | undefined {
  if (!day) return undefined;
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

function DayPickerField({
  value,
  onChange,
  disabled,
  isDayDisabled,
  fallbackMonth,
}: {
  value: string;
  onChange: (day: string) => void;
  disabled: boolean;
  isDayDisabled?: (date: Date) => boolean;
  // Mes que se muestra al abrir si aún no hay fecha escogida.
  fallbackMonth?: Date;
}) {
  const [open, setOpen] = useState(false);
  const selected = fromCalendarDay(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <FormControl>
          <Button
            variant="outline"
            disabled={disabled}
            className={cn("w-full pl-3 text-left font-normal", !value && "text-muted-foreground")}
          >
            {value ? formatPeriodDay(value) : <span>Escoge una fecha</span>}
            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
          </Button>
        </FormControl>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected ?? fallbackMonth}
          onSelect={(date) => {
            onChange(date ? toCalendarDay(date) : "");
            setOpen(false);
          }}
          disabled={isDayDisabled}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}

export function PeriodForm() {
  const [error, setError] = useState<string | undefined>("");
  const [success, setSuccess] = useState<string | undefined>("");
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof AcademicPeriodSchema>>({
    resolver: zodResolver(AcademicPeriodSchema),
    defaultValues: {
      year: new Date().getFullYear(),
      startsOn: "",
      endsOn: "",
    },
  });
  const startsOn = form.watch("startsOn");

  const onSubmit = (values: z.infer<typeof AcademicPeriodSchema>) => {
    setError("");
    setSuccess("");
    startTransition(async () => {
      const response = await createAcademicPeriod(values);
      setError(response.error);
      setSuccess(response.success);
      if (response.success) form.reset();
    });
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="year"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Año</FormLabel>
                <FormControl>
                  <Input {...field} type="number" disabled={isPending} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="term"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Periodo</FormLabel>
                {/* `?? ""` mantiene el Select controlado: con `undefined` tras
                    form.reset() Radix conserva la opción anterior en pantalla y
                    volver a escogerla no dispara onValueChange. */}
                <Select
                  onValueChange={field.onChange}
                  value={field.value ?? ""}
                  disabled={isPending}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Escoge el tipo" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="1">Semestre I</SelectItem>
                    <SelectItem value="2">Semestre II</SelectItem>
                    <SelectItem value="3">Intensivo</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="startsOn"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>Primer día</FormLabel>
                <DayPickerField
                  value={field.value}
                  onChange={field.onChange}
                  disabled={isPending}
                />
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="endsOn"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>Último día</FormLabel>
                <DayPickerField
                  value={field.value}
                  onChange={field.onChange}
                  disabled={isPending}
                  fallbackMonth={fromCalendarDay(startsOn)}
                  // Ni antes de hoy (un periodo terminado no se puede crear) ni
                  // antes del primer día.
                  isDayDisabled={(date) => {
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    const start = fromCalendarDay(startsOn);
                    return date < today || (start !== undefined && date <= start);
                  }}
                />
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormDescription>
          Cada semestre crea también su logro &quot;Mentor&quot;. El intensivo no
          tiene lista de mentores propia: siguen activos los del semestre anterior.
        </FormDescription>
        <FormError message={error} />
        <FormSuccess message={success} />
        <Button disabled={isPending} type="submit">
          Crear periodo
        </Button>
      </form>
    </Form>
  );
}
