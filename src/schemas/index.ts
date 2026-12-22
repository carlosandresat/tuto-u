import * as z from "zod";
import { format } from "date-fns";
import { SESSION_MODALITIES } from "@/lib/session-modality";
import {
  BOOKING_HORIZON_DAYS,
  FIRST_START_HOUR,
  LAST_START_HOUR,
  MIN_ADVANCE_MS,
  isOfferedAvailabilitySlot,
  isOfferedStartTime,
  isWithinBookingHorizon,
} from "@/lib/booking-rules";

export const LoginSchema = z.object({
  email: z
    .string({
      required_error: "Por favor ingresa tu correo institucional.",
    })
    // Normalizar ANTES de validar: el correo se guarda y se busca en
    // minúsculas, así que `Ana@YachayTech.edu.ec` es la misma cuenta.
    .trim()
    .toLowerCase()
    .email("Correo inválido, revisa la sintaxis.")
    .endsWith("@yachaytech.edu.ec", {
      message: "El correo debe terminar con @yachaytech.edu.ec",
    }),
  password: z.string().min(1, {
    message: "Debes ingresar tu contraseña",
  }),
});

export const AcceptTermsSchema = z.object({
  acceptTerms: z
    .boolean({
      required_error: "Debes aceptar los Términos y la Política de Privacidad",
    })
    .refine((accepted) => accepted, {
      message: "Debes aceptar los Términos y la Política de Privacidad",
    }),
});

export const DeleteAccountSchema = z.object({
  password: z
    .string({ required_error: "Ingresa tu contraseña para confirmar" })
    .min(1, "Ingresa tu contraseña para confirmar"),
});

export const RegisterSchema = z.object({
  firstname: z
    .string({
      required_error: "Por favor ingresa tus nombres",
    })
    .min(3, "Tu nombre debe incluir más de 3 caracteres")
    .max(24, "Tu nombre debe contener menos de 24 caracteres"),
  lastname: z
    .string({
      required_error: "Por favor ingresa tus apellidos",
    })
    .min(3, "Tu apellido debe incluir más de 3 caracteres")
    .max(24, "Tu apellido debe contener menos de 24 caracteres"),
  email: z
    .string({
      required_error: "Por favor ingresa tu correo institucional.",
    })
    // Normalizar ANTES de validar: el correo se guarda y se busca en
    // minúsculas, así que `Ana@YachayTech.edu.ec` es la misma cuenta.
    .trim()
    .toLowerCase()
    .email("Correo inválido, revisa la sintaxis.")
    .endsWith("@yachaytech.edu.ec", {
      message: "El correo debe terminar con @yachaytech.edu.ec",
    }),
  password: z
    .string({
      required_error: "Por favor ingresa una contraseña",
    })
    .min(8, "La contraseña debe contener mínimo 8 caracteres")
    .max(16, "La contraseña debe contener máximo 16 caracteres"),
  acceptTerms: AcceptTermsSchema.shape.acceptTerms,
});

export const UserPricingSchema = z.object({
  durations: z.array(z.string()),
  priceHalfHour: z.coerce.number().multipleOf(0.01).optional(),
  priceOneHour: z.coerce.number().multipleOf(0.01).optional(),
  priceOneHalfHour: z.coerce.number().multipleOf(0.01).optional(),
  priceTwoHours: z.coerce.number().multipleOf(0.01).optional(),
  priceTwoHalfHours: z.coerce.number().multipleOf(0.01).optional(),
  priceThreeHours: z.coerce.number().multipleOf(0.01).optional(),
});

export const UserCoursesSchema = z.object({
  courses: z.array(z.coerce.number()),
});

export const UserAvailabilitySchema = z.object({
  mondayAvailability: z.array(z.string()),
  tuesdayAvailability: z.array(z.string()),
  wednesdayAvailability: z.array(z.string()),
  thursdayAvailability: z.array(z.string()),
  fridayAvailability: z.array(z.string()),
  saturdayAvailability: z.array(z.string()),
  sundayAvailability: z.array(z.string()),
});

/**
 * Formulario de solicitud: `slot` es el instante UTC (ISO) de un horario libre
 * que devolvió el servidor, así que el navegador no convierte husos horarios.
 */
export const SlotSessionRequestSchema = z
  .object({
    course: z.string().min(1, "Tienes que escoger un curso."),
    slot: z.string().min(1, "Tienes que escoger un horario."),
    tutor: z.string().min(1, "Tienes que escoger un tutor."),
    duration: z.string().min(1, "Tienes que escoger una duración."),
    topic: z
      .string({
        required_error: "Tienes que ingresar un tema.",
      })
      .min(5, "Mínimo 5 caracteres")
      .max(100, "Máximo 100 caracteres"),
    place: z.string().max(100, "Máximo 100 caracteres").optional(),
    isOnline: z.boolean(),
  })
  .refine(
    (schema) => !schema.slot || Date.parse(schema.slot) >= Date.now() + MIN_ADVANCE_MS,
    {
      message: "Debes solicitar la tutoría con 8 horas de anticipación",
      path: ["slot"],
    }
  );

export type SlotSessionRequest = z.infer<typeof SlotSessionRequestSchema>;

/** Al aceptar una sesión presencial, el tutor confirma o propone el lugar. */
export const AcceptInPersonSchema = z.object({
  place: z
    .string({ required_error: "Indica dónde será la tutoría." })
    .trim()
    .min(3, "Indica dónde será la tutoría.")
    .max(100, "Máximo 100 caracteres"),
});

/**
 * Al aceptar una sesión online, el tutor pega el enlace de la videollamada.
 * Solo https: el enlace se muestra como `<a href>` al estudiante, así que
 * `javascript:` u otros esquemas no pueden pasar.
 */
export const AcceptOnlineSchema = z.object({
  meetingUrl: z
    .string({ required_error: "Pega el enlace de la videollamada." })
    .trim()
    .max(300, "El enlace es demasiado largo.")
    .refine((value) => {
      try {
        return new URL(value).protocol === "https:";
      } catch {
        return false;
      }
    }, "Pega un enlace válido que empiece con https://"),
});

export const RateSessionSchema = z.object({
  rate: z.number().min(0).max(5).multipleOf(0.5),
  comment: z.string().max(80, "El comentario no debe contener más de 80 caracteres").optional()
});

/** Solicitud en el servidor: repite los límites con los que `listFreeSlots` ofrece horarios. */
export const IndividualSessionActionSchema = z
  .object({
    tutorId: z.string().min(1, "Tutor inválido"),
    courseId: z.number().int().positive(),
    sessionDateTime: z.string().datetime({ message: "Fecha/hora inválida" }),
    duration: z.number().int().positive(),
    place: z.string().optional(),
    online: z.boolean(),
    topic: z
      .string()
      .min(5, "Mínimo 5 caracteres")
      .max(100, "Máximo 100 caracteres"),
  })
  .refine(
    (schema) => {
      return new Date(schema.sessionDateTime).getTime() >= Date.now() + MIN_ADVANCE_MS;
    },
    {
      message: "Debes solicitar la tutoría con 8 horas de anticipación",
      path: ["sessionDateTime"],
    }
  )
  .refine((schema) => isWithinBookingHorizon(new Date(schema.sessionDateTime), new Date()), {
    message: `Solo puedes solicitar tutorías para los próximos ${BOOKING_HORIZON_DAYS} días`,
    path: ["sessionDateTime"],
  })
  .refine((schema) => isOfferedStartTime(new Date(schema.sessionDateTime)), {
    message: `La tutoría debe empezar a una hora en punto, entre las ${FIRST_START_HOUR}:00 y las ${LAST_START_HOUR}:00 (hora de Ecuador)`,
    path: ["sessionDateTime"],
  });

export const UserBasicsSchema = z.object({
  description: z
    .string()
    .max(160, "La descripción no debe contener más de 160 caracteres")
    .optional(),
  whatsapp: z
    .string()
    .refine((val) => val.startsWith("+"), {
      message: "El número debe comenzar con '+'.",
    })
    .refine((val) => /^\+\d+$/.test(val), {
      message:
        "El número solo debe contener dígitos después del '+', sin espacios ni guiones.",
    })
    .refine((val) => val.length >= 10 && val.length <= 16, {
      message: "El número debe tener entre 10 y 16 caracteres en total.",
    })
    .optional(),
});

/** Modalidad de las tutorías que elige el tutor en su configuración. */
export const UserModalitySchema = z.object({
  sessionModality: z.enum(SESSION_MODALITIES, {
    required_error: "Escoge una modalidad",
    invalid_type_error: "Escoge una modalidad válida",
  }),
});

export const SessionReportSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Describe qué ocurrió en la sesión")
    .max(120, "La descripción no debe contener más de 120 caracteres")
})

/** Id de `IndividualSession` recibido por una acción de servidor. */
export const SessionIdSchema = z.number().int().positive();

/** Versión de servidor de `RateSessionSchema`: incluye la sesión. */
export const RateSessionActionSchema = RateSessionSchema.extend({
  sessionId: SessionIdSchema,
});

/**
 * Disponibilidad semanal tal como se guarda: bloques UTC sin repetir, solo en
 * las horas que ofrece el formulario.
 */
export const TutorAvailabilityEntriesSchema = z
  .array(
    z
      .object({
        dayOfWeek: z.number().int().min(0).max(6),
        timeSlot: z.number().int().min(0).max(23),
      })
      .refine(isOfferedAvailabilitySlot, { message: "Hay horarios fuera de las horas permitidas" })
  )
  .max(7 * 24)
  .refine(
    (entries) =>
      new Set(entries.map((e) => e.dayOfWeek * 24 + e.timeSlot)).size === entries.length,
    { message: "Hay horarios repetidos" }
  );

export const ResetSchema = z.object({
  email: z
    .string({
      required_error: "Por favor ingresa tu correo institucional.",
    })
    // Normalizar ANTES de validar: el correo se guarda y se busca en
    // minúsculas, así que `Ana@YachayTech.edu.ec` es la misma cuenta.
    .trim()
    .toLowerCase()
    .email("Correo inválido, revisa la sintaxis.")
    .endsWith("@yachaytech.edu.ec", {
      message: "El correo debe terminar con @yachaytech.edu.ec",
    }),
});

export const NewPasswordSchema = z.object({
  password: z
    .string({
      required_error: "Por favor ingresa una contraseña",
    })
    .min(8, "La contraseña debe contener mínimo 8 caracteres")
    .max(16, "La contraseña debe contener máximo 16 caracteres"),
});

export const VerificationCodeSchema = z.object({
  code: z
    .string({
      required_error: "Ingresa el código de verificación.",
    })
    .trim()
    .regex(/^\d{6}$/, "El código debe tener 6 dígitos numéricos"),
});

const CalendarDaySchema = (message: string) =>
  z.string({ required_error: message }).regex(/^\d{4}-\d{2}-\d{2}$/, message);

export const AcademicPeriodSchema = z
  .object({
    year: z.coerce
      .number({ invalid_type_error: "Ingresa un año válido" })
      .int("Ingresa un año válido")
      .min(2024, "Ingresa un año válido")
      .max(2100, "Ingresa un año válido"),
    // "3" = intensivo (ver TERM en src/lib/academic-period.ts).
    term: z.enum(["1", "2", "3"], {
      required_error: "Escoge el tipo de periodo",
      invalid_type_error: "Escoge el tipo de periodo",
    }),
    startsOn: CalendarDaySchema("Escoge la fecha de inicio"),
    endsOn: CalendarDaySchema("Escoge la fecha de fin"),
  })
  .refine((schema) => schema.startsOn < schema.endsOn, {
    message: "La fecha de fin debe ser posterior a la de inicio",
    path: ["endsOn"],
  });

export const MentorEmailsSchema = z.object({
  periodId: z.coerce.number().int().positive("Escoge un periodo"),
  emails: z
    .string({ required_error: "Ingresa al menos un correo" })
    .trim()
    .min(1, "Ingresa al menos un correo"),
});

export const MentorAdminEmailSchema = z.object({
  email: z
    .string({
      required_error: "Por favor ingresa un correo institucional.",
    })
    .trim()
    .email("Correo inválido, revisa la sintaxis.")
    .endsWith("@yachaytech.edu.ec", {
      message: "El correo debe terminar con @yachaytech.edu.ec",
    }),
});
