"use client";

import Link from "next/link";
import { useFormContext } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

/**
 * Casilla de aceptación de los Términos y la Política de Privacidad. Va dentro
 * de un `<Form>` cuyo esquema tenga `acceptTerms` (ver AcceptTermsSchema).
 */
export function TermsCheckboxField({ disabled }: { disabled?: boolean }) {
  const { control } = useFormContext<{ acceptTerms: boolean }>();

  return (
    <FormField
      control={control}
      name="acceptTerms"
      render={({ field }) => (
        <FormItem>
          <div className="flex items-start gap-3">
            <FormControl>
              <Checkbox
                ref={field.ref}
                name={field.name}
                checked={field.value ?? false}
                onCheckedChange={(checked) => field.onChange(checked === true)}
                onBlur={field.onBlur}
                disabled={disabled}
                className="mt-0.5"
              />
            </FormControl>
            {/* En otra pestaña, para no perder lo que ya se escribió. */}
            <FormLabel className="font-normal leading-5">
              He leído y acepto los{" "}
              <Link
                href="/terms"
                target="_blank"
                className="font-medium underline underline-offset-4"
              >
                Términos y Condiciones
              </Link>{" "}
              y la{" "}
              <Link
                href="/privacy"
                target="_blank"
                className="font-medium underline underline-offset-4"
              >
                Política de Privacidad
              </Link>
              .
            </FormLabel>
          </div>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
