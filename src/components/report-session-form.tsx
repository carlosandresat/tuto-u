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
import { useState, useTransition } from "react";
import { z } from "zod";
import { reportSession } from "@/actions/sessions-data";

import { SessionReportSchema } from "@/schemas";
import { FormError } from "@/components/form-error";

export function ReportSessionForm({
  sessionId,
}: {
  sessionId: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | undefined>();

  const form = useForm<z.infer<typeof SessionReportSchema>>({
    resolver: zodResolver(SessionReportSchema),
  });

  function onSubmit(data: z.infer<typeof SessionReportSchema>) {
    startTransition(async () => {
      setError(undefined);
      const res = await reportSession(sessionId, data.description);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      window.location.reload();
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
                coméntanos tu inconveniente durante la tutoría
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
