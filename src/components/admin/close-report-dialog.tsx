"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { closeReport } from "@/actions/reports";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { CloseReportSchema } from "@/schemas/reports";

const OUTCOMES = [
  {
    value: "resolved",
    label: "Válido",
    description: "La tutoría sigue sin contar en los promedios.",
  },
  {
    value: "dismissed",
    label: "Infundado",
    description:
      "La tutoría vuelve a contar en los promedios, sin el 0 automático que deja un reporte.",
  },
] as const;

export function CloseReportDialog({
  reportId,
  reporterName,
}: {
  reportId: number;
  reporterName: string;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof CloseReportSchema>>({
    resolver: zodResolver(CloseReportSchema),
    defaultValues: { reportId, notes: "" },
  });

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) form.reset();
  };

  const onSubmit = (values: z.infer<typeof CloseReportSchema>) =>
    startTransition(async () => {
      const response = await closeReport(values).catch(() => ({
        error: "No pudimos conectar con el servidor. Inténtalo de nuevo.",
      }));
      // En un toast y no en el diálogo: si otro admin ya lo cerró, la página se
      // actualiza y el diálogo desaparece con la tarjeta.
      if ("error" in response) {
        toast({ variant: "destructive", title: response.error });
        return;
      }
      onOpenChange(false);
      toast({ title: response.success });
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" aria-label={`Cerrar el reporte de ${reporterName}`}>
          Cerrar reporte
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cerrar el reporte de {reporterName}</DialogTitle>
          <DialogDescription>
            No se puede deshacer. Quien reportó recibirá un correo que dice que lo revisamos, sin
            el resultado.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Resultado</FormLabel>
                  <FormControl>
                    <RadioGroup
                      aria-label="Resultado"
                      value={field.value ?? ""}
                      onValueChange={field.onChange}
                      disabled={isPending}
                    >
                      {OUTCOMES.map(({ value, label, description }) => (
                        <label key={value} className="flex items-start gap-3 rounded-md border p-3">
                          <RadioGroupItem value={value} className="mt-0.5 shrink-0" />
                          <span className="text-sm">
                            <span className="font-medium">{label}</span>
                            <span className="block text-muted-foreground">{description}</span>
                          </span>
                        </label>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nota interna (opcional)</FormLabel>
                  <FormControl>
                    <Textarea {...field} disabled={isPending} />
                  </FormControl>
                  <FormDescription>Solo la ven los admins.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => onOpenChange(false)}
              >
                Volver
              </Button>
              <Button type="submit" disabled={isPending}>
                Cerrar reporte
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
