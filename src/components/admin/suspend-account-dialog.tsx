"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { suspendAccount } from "@/actions/suspensions";
import { FormError } from "@/components/form-error";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { APP_TIME_ZONE_LABEL } from "@/lib/app-time";
import { SuspendAccountSchema } from "@/schemas/suspensions";

export function SuspendAccountDialog({
  userId,
  name,
  onChange,
}: {
  userId: string;
  name: string;
  onChange?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof SuspendAccountSchema>>({
    resolver: zodResolver(SuspendAccountSchema),
    defaultValues: { userId, reason: "", until: "" },
  });

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      form.reset();
      setError(undefined);
    }
  };

  const onSubmit = (values: z.infer<typeof SuspendAccountSchema>) => {
    setError(undefined);
    startTransition(async () => {
      const response = await suspendAccount(values).catch(() => ({
        error: "No pudimos conectar con el servidor. Inténtalo de nuevo.",
      }));
      if ("error" in response) {
        setError(response.error);
        return;
      }
      onOpenChange(false);
      toast({ title: response.success });
      onChange?.();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Suspender la cuenta de ${name}`}>
          Suspender cuenta
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Suspender a {name}</DialogTitle>
          <DialogDescription>Esto es lo que pasa al suspender una cuenta:</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>No podrá iniciar sesión, y la sesión que tenga abierta se cierra.</li>
          <li>Su perfil se oculta y nadie podrá pedirle tutorías.</li>
          <li>
            Sus tutorías ya aceptadas se conservan. No podrá verlas ni cancelarlas; la otra
            persona sí.
          </li>
          <li>
            Las tutorías abiertas que publicó siguen en pie para quienes ya se unieron, que pueden
            salir. Nadie más podrá unirse. Después de suspenderla, podrás cancelarlas aquí mismo.
          </li>
        </ul>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Motivo</FormLabel>
                  <FormControl>
                    <Textarea {...field} disabled={isPending} />
                  </FormControl>
                  <FormDescription>
                    La persona lo verá al intentar entrar. No menciones quién la reportó.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="until"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Fecha final (opcional)</FormLabel>
                  <FormControl>
                    <Input {...field} type="datetime-local" disabled={isPending} />
                  </FormControl>
                  <FormDescription>
                    {APP_TIME_ZONE_LABEL}. Si la dejas vacía, dura hasta que un admin la levante.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormError message={error} />
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => onOpenChange(false)}
              >
                Volver
              </Button>
              <Button type="submit" variant="destructive" disabled={isPending}>
                Suspender cuenta
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
