"use client";

import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { acceptTerms } from "@/actions/terms";
import { TermsCheckboxField } from "@/components/legal/terms-checkbox-field";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { toast } from "@/components/ui/use-toast";
import { AcceptTermsSchema } from "@/schemas";

export function AcceptTermsForm({ callbackUrl }: { callbackUrl: string }) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof AcceptTermsSchema>>({
    resolver: zodResolver(AcceptTermsSchema),
    defaultValues: { acceptTerms: false },
  });

  function onSubmit(data: z.infer<typeof AcceptTermsSchema>) {
    startTransition(async () => {
      // Si sale bien, la acción redirige y no devuelve nada.
      const response = await acceptTerms(data, callbackUrl);
      if (response?.error) {
        toast({ title: "¡Error!", description: response.error });
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-6">
        <TermsCheckboxField disabled={isPending} />
        <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
          Aceptar y continuar
        </Button>
      </form>
    </Form>
  );
}
