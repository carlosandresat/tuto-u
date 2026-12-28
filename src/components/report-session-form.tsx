"use client";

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
import { Textarea } from "@/components/ui/textarea";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { z } from "zod";
import { reportSession } from "@/actions/sessions-data";

import { SessionReportSchema } from "@/schemas";
import { FormError } from "@/components/form-error";
import { useSessionAction } from "@/components/use-session-action";

export function ReportSessionForm({
  sessionId,
  onSuccess,
}: {
  sessionId: number;
  /** El reporte se guardó y la lista ya está actualizada. */
  onSuccess?: () => void;
}) {
  const { isPending, run } = useSessionAction();
  const [error, setError] = useState<string | undefined>();

  const form = useForm<z.infer<typeof SessionReportSchema>>({
    resolver: zodResolver(SessionReportSchema),
  });

  function onSubmit(data: z.infer<typeof SessionReportSchema>) {
    setError(undefined);
    run(() => reportSession(sessionId, data.description), {
      onSuccess: () => onSuccess?.(),
      onError: setError,
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-6">
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Descripción</FormLabel>
              <FormControl>
                <Textarea
                  disabled={isPending}
                  placeholder="Inasistencia, incumplimiento de pago, conducta inapropiada, acoso, etc..."
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Lamentamos que hayas tenido una mala experiencia. Por favor
                coméntanos tu inconveniente durante la tutoría. Después de
                reportarla ya no podrás calificarla.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormError message={error} />
        <Button
          type="submit"
          variant="destructive"
          disabled={isPending}
          className="w-full sm:w-auto"
        >
          Reportar
        </Button>
      </form>
    </Form>
  );
}
