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
import { Input } from "@/components/ui/input";
import { login } from "@/actions/login";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { z } from "zod";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "@/components/ui/use-toast";

import { LEGAL_CONTACT_EMAIL } from "@/lib/legal";
import { LoginSchema } from "@/schemas";
import { CALLBACK_URL_PARAM } from "@/routes";

export function LoginForm() {
  const router = useRouter();
  // Lo fija proxy.ts al mandar aquí a alguien sin sesión. Se pasa tal cual:
  // login() lo valida con safeCallbackUrl, que es la única fuente de verdad.
  const callbackUrl = useSearchParams().get(CALLBACK_URL_PARAM) ?? undefined;
  const [isPending, startTransition] = useTransition();
  const [suspension, setSuspension] = useState<{ reason: string | null; until: string | null }>();

  const form = useForm<z.infer<typeof LoginSchema>>({
    resolver: zodResolver(LoginSchema),
  });

  function onSubmit(data: z.infer<typeof LoginSchema>) {
    startTransition(async () => {
      setSuspension(undefined);
      const response = await login(data, callbackUrl);
      // Chequear esta clave PRIMERO: antes ninguna función revisaba nada más
      // que response.error, así que un login() que devolviera
      // { verificationRequired: true } se veía como un login exitoso que no
      // llevaba a ninguna parte.
      if (response && response.verificationRequired) {
        toast({
          title: "Verifica tu correo",
          description: response.success,
        });
        // El callbackUrl viaja por la verificación para volver a la página
        // original después de iniciar sesión de nuevo.
        router.push(
          callbackUrl
            ? `/auth/verify-email?${new URLSearchParams({ [CALLBACK_URL_PARAM]: callbackUrl })}`
            : "/auth/verify-email"
        );
        return;
      }
      if (response && response.suspension) {
        setSuspension(response.suspension);
        return;
      }
      if (response && response.error) {
        toast({
          title: "¡Error!",
          description: response.error,
        });
      }
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-6">
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Correo</FormLabel>
              <FormControl>
                <Input
                  disabled={isPending}
                  type="email"
                  {...field}
                  placeholder="nombre.apellido@yachaytech.edu.ec"
                />
              </FormControl>
              <FormDescription>Ingresa tu correo institucional</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Contraseña</FormLabel>
              <FormControl>
                <Input
                  placeholder="*******"
                  type="password"
                  disabled={isPending}
                  {...field}
                />
              </FormControl>
              <FormDescription>Ingresa tu contraseña de Tuto-U</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {suspension && (
          <Alert className="border-destructive">
            <AlertTitle>Tu cuenta está suspendida</AlertTitle>
            <AlertDescription className="space-y-2 break-words">
              {suspension.reason && <p>Motivo: {suspension.reason}</p>}
              <p>
                {suspension.until
                  ? `Podrás volver a entrar desde el ${suspension.until}.`
                  : "La suspensión no tiene fecha final."}
              </p>
              <p>
                Si crees que es un error, escribe a{" "}
                <a className="underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
                  {LEGAL_CONTACT_EMAIL}
                </a>
                .
              </p>
            </AlertDescription>
          </Alert>
        )}

        <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
          Ingresa
        </Button>
      </form>
    </Form>
  );
}
