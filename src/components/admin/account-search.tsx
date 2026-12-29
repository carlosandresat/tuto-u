"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { findAccounts } from "@/actions/suspensions";
import { AccountList } from "@/components/admin/account-list";
import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { ModeratedAccount } from "@/lib/moderated-account";
import { AccountSearchSchema } from "@/schemas/suspensions";

type Results = { query: string; accounts: ModeratedAccount[]; hasMore: boolean };

export function AccountSearch() {
  const [results, setResults] = useState<Results>();
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const form = useForm<z.infer<typeof AccountSearchSchema>>({
    resolver: zodResolver(AccountSearchSchema),
    defaultValues: { query: "" },
  });

  const search = (query: string) =>
    startTransition(async () => {
      const response = await findAccounts({ query }).catch(() => ({
        error: "No pudimos conectar con el servidor. Inténtalo de nuevo.",
      }));
      if ("error" in response) {
        setError(response.error);
        return;
      }
      setError(undefined);
      setResults({ query, ...response });
    });

  return (
    <div className="space-y-4">
      <Form {...form}>
        {/* POST: enviado antes de que cargue el JavaScript, un GET dejaría el correo en la URL. */}
        <form
          method="post"
          onSubmit={form.handleSubmit(({ query }) => search(query))}
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <FormField
            control={form.control}
            name="query"
            render={({ field }) => (
              <FormItem className="flex-1">
                <FormLabel>Correo o nombre</FormLabel>
                <FormControl>
                  <Input {...field} autoComplete="off" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" disabled={isPending}>
            Buscar
          </Button>
        </form>
      </Form>
      <FormError message={error} />

      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {results &&
          (results.accounts.length === 0
            ? `Ninguna cuenta coincide con «${results.query}».`
            : results.hasMore
              ? `Se muestran las primeras ${results.accounts.length}. Escribe algo más preciso para ver el resto.`
              : `Cuentas encontradas: ${results.accounts.length}`)}
      </p>
      {results && results.accounts.length > 0 && (
        <AccountList accounts={results.accounts} onChange={() => search(results.query)} />
      )}
    </div>
  );
}
