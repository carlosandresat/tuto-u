import * as z from "zod";

export const CANCEL_REASON_MAX_LENGTH = 200;

/** Motivo opcional al cancelar una tutoría. Vacío o solo espacios equivale a no escribirlo. */
export const CancelReasonSchema = z
  .string()
  .trim()
  .max(
    CANCEL_REASON_MAX_LENGTH,
    `El motivo no debe contener más de ${CANCEL_REASON_MAX_LENGTH} caracteres`
  )
  .nullish()
  .transform((reason) => reason || null);
