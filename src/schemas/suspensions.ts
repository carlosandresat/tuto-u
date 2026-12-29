import * as z from "zod";
import { appDateTimeToUtc, formatAppClock, getAppDateKey } from "@/lib/app-time";

/**
 * "2027-01-05T18:00", como lo entrega un `<input type="datetime-local">`, leído
 * como hora de Ecuador. Devuelve null si no es una fecha que exista.
 */
export const parseAppDateTimeInput = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = appDateTimeToUtc(new Date(year, month - 1, day), hour, minute);
  // Un 31 de febrero pasaría a marzo: al volver al texto ya no coincide.
  return `${getAppDateKey(date)}T${formatAppClock(date)}` === value ? date : null;
};

const AccountIdSchema = z.string().min(1, "Cuenta inválida").max(64, "Cuenta inválida");

export const SuspendAccountSchema = z.object({
  userId: AccountIdSchema,
  reason: z
    .string()
    .trim()
    .min(5, "Escribe el motivo (mínimo 5 caracteres)")
    .max(300, "El motivo no debe contener más de 300 caracteres"),
  // Vacío: hasta que un admin la levante.
  until: z.string().superRefine((value, ctx) => {
    if (value === "") return;
    const date = parseAppDateTimeInput(value);
    if (!date) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Fecha u hora inválida" });
    } else if (date.getTime() <= Date.now()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Elige una fecha futura" });
    }
  }),
});

export const LiftSuspensionSchema = z.object({ userId: AccountIdSchema });

export const AccountSearchSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, "Escribe al menos 2 caracteres")
    .max(100, "Máximo 100 caracteres"),
});
