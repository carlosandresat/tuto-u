"use client";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTransition } from "react";
import { z } from "zod";
import { toast } from "@/components/ui/use-toast";

import { UserModalitySchema } from "@/schemas";
import { updateUserModality } from "@/actions/user-configuration";
import {
  SESSION_MODALITIES,
  SESSION_MODALITY_DESCRIPTIONS,
  SESSION_MODALITY_LABELS,
  type SessionModality,
} from "@/lib/session-modality";

export function ProfileModalityForm({
  modalityConfig,
}: {
  modalityConfig: SessionModality;
}) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof UserModalitySchema>>({
    resolver: zodResolver(UserModalitySchema),
    defaultValues: {
      sessionModality: modalityConfig,
    },
  });

  function onSubmit(data: z.infer<typeof UserModalitySchema>) {
    startTransition(async () => {
      const result = await updateUserModality(data);
      if ("error" in result) {
        toast({ variant: "destructive", title: result.error });
        return;
      }
      toast({
        title: "¡Has actualizado tu modalidad!",
      });
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-6">
        <FormField
          control={form.control}
          name="sessionModality"
          render={({ field }) => (
            <FormItem className="space-y-3">
              <FormLabel className="font-bold">Modalidad de tus tutorías:</FormLabel>
              <FormControl>
                <RadioGroup
                  aria-label="Modalidad de tus tutorías"
                  className="max-w-screen-sm gap-3"
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={isPending}
                >
                  {SESSION_MODALITIES.map((modality) => (
                    <FormItem
                      key={modality}
                      className="flex items-start gap-3 space-y-0 rounded-md border p-4"
                    >
                      <FormControl>
                        <RadioGroupItem value={modality} className="mt-0.5" />
                      </FormControl>
                      <div className="space-y-1">
                        <FormLabel className="font-medium">
                          {SESSION_MODALITY_LABELS[modality]}
                        </FormLabel>
                        <FormDescription>
                          {SESSION_MODALITY_DESCRIPTIONS[modality]}
                        </FormDescription>
                      </div>
                    </FormItem>
                  ))}
                </RadioGroup>
              </FormControl>
              <FormMessage></FormMessage>
            </FormItem>
          )}
        />

        <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
          Guardar
        </Button>
      </form>
    </Form>
  );
}
