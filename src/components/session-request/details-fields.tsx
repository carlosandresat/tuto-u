"use client";

import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatSessionPrice } from "@/components/mentor-badge";
import { ModalityBadge } from "@/components/modality-badge";
import { ChoiceButton } from "@/components/session-request/choice-button";
import { formatDurationShort } from "@/lib/slot-groups";
import {
  forcedOnlineValue,
  modalityMismatchMessage,
  type SessionModality,
} from "@/lib/session-modality";
import type { SlotSessionRequest } from "@/schemas";

/** Lugares frecuentes que se pueden elegir con un toque; se pueden detallar a mano. */
const PLACE_SUGGESTIONS = ["Biblioteca", "Sala de estudio"];

/**
 * Duración, modalidad, lugar y tema: lo último que se pide antes de enviar,
 * igual en /request y en la solicitud desde el perfil del tutor.
 */
export function SessionDetailsFields({
  form,
  sessionModality,
  pricing,
}: {
  form: UseFormReturn<SlotSessionRequest>;
  sessionModality: SessionModality;
  /** Precio ya resuelto para mostrar (0 = gratis). */
  pricing: { duration: number; price: string | number }[];
}) {
  // Con ONLINE o IN_PERSON el tutor fija la modalidad; con BOTH elige el
  // estudiante. El servidor la vuelve a comprobar (requestIndividualSession).
  const forcedOnline = forcedOnlineValue(sessionModality);
  const modalityNotice = modalityMismatchMessage(sessionModality);

  useEffect(() => {
    if (forcedOnline !== null) {
      form.setValue("isOnline", forcedOnline);
    }
  }, [forcedOnline, form]);

  const isOnline = form.watch("isOnline");

  return (
    <div className="flex flex-col gap-6">
      <FormField
        control={form.control}
        name="duration"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Duración</FormLabel>
            <div role="group" aria-label="Duración" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {pricing.map((row) => (
                <ChoiceButton
                  key={row.duration}
                  selected={field.value === row.duration.toString()}
                  onClick={() => field.onChange(row.duration.toString())}
                  className="flex flex-col items-center justify-center px-2 py-1.5"
                >
                  <span className="font-semibold">{formatDurationShort(row.duration)}</span>
                  <span className="text-xs">{formatSessionPrice(row.price)}</span>
                </ChoiceButton>
              ))}
            </div>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name="isOnline"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Modalidad</FormLabel>
            {forcedOnline === null ? (
              <div role="group" aria-label="Modalidad" className="grid grid-cols-2 gap-2">
                <ChoiceButton selected={!field.value} onClick={() => field.onChange(false)}>
                  Presencial
                </ChoiceButton>
                <ChoiceButton selected={field.value} onClick={() => field.onChange(true)}>
                  Online
                </ChoiceButton>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm text-muted-foreground">
                <ModalityBadge modality={sessionModality} />
                {modalityNotice}.
              </div>
            )}
          </FormItem>
        )}
      />

      {isOnline ? (
        <p className="text-sm text-muted-foreground">
          El tutor te enviará el enlace de la videollamada cuando acepte.
        </p>
      ) : (
        <FormField
          control={form.control}
          name="place"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Lugar</FormLabel>
              <div role="group" aria-label="Lugares frecuentes" className="flex flex-wrap gap-2">
                {PLACE_SUGGESTIONS.map((place) => (
                  <ChoiceButton
                    key={place}
                    selected={field.value === place}
                    onClick={() => field.onChange(place)}
                    className="rounded-full px-4"
                  >
                    {place}
                  </ChoiceButton>
                ))}
                <ChoiceButton
                  selected={!field.value}
                  onClick={() => field.onChange("")}
                  className="rounded-full px-4"
                >
                  Que el tutor proponga
                </ChoiceButton>
              </div>
              <FormControl>
                <Input
                  {...field}
                  value={field.value ?? ""}
                  placeholder="Ej.: biblioteca, segundo piso, sala 3"
                  className="h-11 text-base md:text-sm"
                />
              </FormControl>
              <FormDescription>
                Si lo dejas vacío, el tutor te propondrá un lugar.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
      )}

      <FormField
        control={form.control}
        name="topic"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Tema</FormLabel>
            <FormControl>
              <Textarea
                {...field}
                value={field.value ?? ""}
                rows={3}
                placeholder="Ej.: integrales por partes del deber 4"
                className="resize-none text-base md:text-sm"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
