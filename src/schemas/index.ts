import * as z from "zod";
import { format } from "date-fns";
import { appDateTimeToUtc } from "@/lib/app-time";
import { SESSION_MODALITIES } from "@/lib/session-modality";

const MIN_ADVANCE_MS = 8 * 60 * 60 * 1000;

/**
 * `date` es el día pulsado en el calendario y `time` ("HH:MM") es hora de
 * Ecuador: la interfaz siempre pide la hora en ese huso (ver app-time.ts).
 */
const hasMinimumAdvance = (date: Date, time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return appDateTimeToUtc(date, hours, minutes).getTime() >= Date.now() + MIN_ADVANCE_MS;
};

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

export const IndividualSessionRequestSchema = z
  .object({
    date: z.date({
      required_error: "Tienes que escoger una fecha.",
    }),
    course: z.string({
      required_error: "Tienes que escoger un curso.",
    }),
    time: z
      .string({
        required_error: "Tienes que escoger una hora.",
      })
      .min(4, "Debes ingresar una hora válida"),
    tutor: z
      .string({
        required_error: "Tienes que escoger un tutor.",
      })
      .min(1, "Tienes que escoger un tutor."),
    duration: z.string({
      required_error: "Tienes que escoger una duración.",
    }).min(1, "Tienes que escoger una duración"),
    topic: z
      .string({
        required_error: "Tienes que ingresar un tema.",
      })
      .min(5, "Mínimo 5 caracteres")
      .max(100, "Máximo 100 caracteres"),
    place: z.string().optional(),
    isOnline: z.boolean(),
  })
  .refine(
    (schema) => hasMinimumAdvance(schema.date, schema.time),
    {
      message: "Debes solicitar la tutoría con 8 horas de anticipación",
      path: ["time"],
    }
  );

export const RateSessionSchema = z.object({
  rate: z.number().min(0).max(5).multipleOf(0.5),
  comment: z.string().max(80, "El comentario no debe contener más de 80 caracteres").optional()
});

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
      const minAdvanceTime = Date.now() + 8 * 60 * 60 * 1000; // 8h en ms
      return new Date(schema.sessionDateTime).getTime() >= minAdvanceTime;
    },
    {
      message: "Debes solicitar la tutoría con 8 horas de anticipación",
      path: ["sessionDateTime"],
    }
  );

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

/** Disponibilidad semanal tal como se guarda: bloques UTC sin repetir. */
export const TutorAvailabilityEntriesSchema = z
  .array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      timeSlot: z.number().int().min(0).max(23),
    })
  )
  .max(7 * 24)
  .refine(
    (entries) =>
      new Set(entries.map((e) => e.dayOfWeek * 24 + e.timeSlot)).size === entries.length,
    { message: "Hay horarios repetidos" }
  );

export const ProfileSessionRequestSchema = z
  .object({
    date: z.date({
      required_error: "Tienes que escoger una fecha.",
    }),
    course: z.string({
      required_error: "Tienes que escoger un curso.",
    }),
    time: z
      .string({
        required_error: "Tienes que escoger una hora.",
      })
      .min(4, "Debes ingresar una hora válida"),
    duration: z
      .string({
        required_error: "Tienes que escoger una duración.",
      })
      .min(1, "Tienes que escoger una duración"),
    topic: z
      .string({
        required_error: "Tienes que ingresar un tema.",
      })
      .min(5, "Mínimo 5 caracteres")
      .max(100, "Máximo 100 caracteres"),
    place: z.string().optional(),
    isOnline: z.boolean(),
  })
  .refine(
    (schema) => hasMinimumAdvance(schema.date, schema.time),
    {
      message: "Debes solicitar la tutoría con 8 horas de anticipación",
      path: ["time"],
    }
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
