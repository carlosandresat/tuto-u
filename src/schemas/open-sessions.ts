import * as z from "zod";
import { FIRST_START_HOUR, LAST_START_HOUR, isOfferedStartTime } from "@/lib/booking-rules";
import {
  MAX_CANCEL_REASON,
  MAX_CAPACITY,
  MAX_PRICE,
  MAX_PUBLISH_DAYS,
  MIN_CAPACITY,
  MIN_PUBLISH_HOURS,
  OPEN_SESSION_DURATIONS,
  isPublishableStart,
} from "@/lib/open-session-rules";
import { AcceptInPersonSchema, AcceptOnlineSchema } from "@/schemas";

/** Id de `OpenSession` recibido por una acción de servidor. */
export const OpenSessionIdSchema = z.number().int().positive();

const PRICE_REQUIRED = "Escribe el precio por persona. Si es gratis, escribe 0.";
const CAPACITY_ERROR = `El cupo va de ${MIN_CAPACITY} a ${MAX_CAPACITY} personas.`;

const commonFields = {
  courseId: z
    .number({ required_error: "Elige una materia.", invalid_type_error: "Elige una materia." })
    .int("Elige una materia.")
    .positive("Elige una materia."),
  startsAt: z
    .string({ required_error: "Elige el día y la hora." })
    .datetime({ message: "Elige el día y la hora." })
    .refine((value) => isOfferedStartTime(new Date(value)), {
      message: `Debe empezar a una hora en punto, entre las ${FIRST_START_HOUR}:00 y las ${LAST_START_HOUR}:00 (hora de Ecuador).`,
    })
    .refine((value) => isPublishableStart(new Date(value)), {
      message: `Publica con al menos ${MIN_PUBLISH_HOURS} horas y como mucho ${MAX_PUBLISH_DAYS} días de anticipación.`,
    }),
  duration: z
    .number({ required_error: "Elige la duración.", invalid_type_error: "Elige la duración." })
    .refine((value) => OPEN_SESSION_DURATIONS.includes(value), "Elige la duración."),
  // Vacío no es gratis: el 0 se escribe a propósito.
  price: z
    .number({ required_error: PRICE_REQUIRED, invalid_type_error: "Escribe un precio válido, como 2.50." })
    .min(0, "El precio no puede ser negativo.")
    .max(MAX_PRICE, `El precio máximo es $${MAX_PRICE}.`)
    .multipleOf(0.01, "Usa como mucho dos decimales."),
  capacity: z
    .number({ required_error: "Escribe cuántas personas caben.", invalid_type_error: CAPACITY_ERROR })
    .int(CAPACITY_ERROR)
    .min(MIN_CAPACITY, CAPACITY_ERROR)
    .max(MAX_CAPACITY, CAPACITY_ERROR),
  topic: z
    .string({ required_error: "Escribe el tema." })
    .trim()
    .min(5, "Mínimo 5 caracteres")
    .max(100, "Máximo 100 caracteres"),
};

/** Lo que recibe `publishOpenSession`. Presencial exige lugar; virtual, un enlace https. */
export const PublishOpenSessionSchema = z.discriminatedUnion("online", [
  z.object({
    ...commonFields,
    online: z.literal(false),
    place: AcceptInPersonSchema.shape.place,
  }),
  z.object({
    ...commonFields,
    online: z.literal(true),
    meetingUrl: AcceptOnlineSchema.shape.meetingUrl,
  }),
]);

export type PublishOpenSessionValues = z.infer<typeof PublishOpenSessionSchema>;

/** Texto de un campo numérico → número; vacío es `undefined`, para que diga que falta. */
const toNumber = (text: string): number | undefined => {
  const value = text.trim().replace(",", ".");
  if (value === "") return undefined;
  return /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
};

/** El formulario guarda textos; al validar los convierte en lo que espera la acción. */
export const PublishOpenSessionFormSchema = z
  .object({
    courseId: z.string(),
    startsAt: z.string(),
    duration: z.string(),
    price: z.string(),
    capacity: z.string(),
    topic: z.string(),
    online: z.boolean(),
    place: z.string(),
    meetingUrl: z.string(),
  })
  .transform((values) => ({
    ...values,
    courseId: toNumber(values.courseId),
    duration: toNumber(values.duration),
    price: toNumber(values.price),
    capacity: toNumber(values.capacity),
  }))
  .pipe(PublishOpenSessionSchema);

export type PublishOpenSessionForm = z.input<typeof PublishOpenSessionFormSchema>;

/** Motivo opcional al cancelar; lo reciben los inscritos. */
export const CancelOpenSessionSchema = z.object({
  openSessionId: OpenSessionIdSchema,
  reason: z
    .string()
    .trim()
    .max(MAX_CANCEL_REASON, `El motivo no debe tener más de ${MAX_CANCEL_REASON} caracteres.`)
    .optional(),
});
