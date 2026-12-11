
import { Resend } from "resend";
import { capitalizeFirstLetter } from "@/lib/utils"
import { APP_TIME_ZONE, formatAppDateTime } from "@/lib/app-time"
import SessionRequestEmail from "@/components/email-templates/session-request";
import SessionResponseEmail from "@/components/email-templates/session-response-email";
import SessionCancelEmail from "@/components/email-templates/session-cancel-email";
import PasswordResetEmail from "@/components/email-templates/password-reset-email";
import VerificationCodeEmail from "@/components/email-templates/verification-code-email";

const resend = new Resend(process.env.RESEND_API_KEY);

const isDev = process.env.NODE_ENV === "development";
const enableEmailInDev = process.env.ENABLE_EMAIL_IN_DEV === "true";
const shouldBypassEmail = isDev && !enableEmailInDev;

/**
 * Resultado de un envío. Resend 3.5 no lanza ante errores de red o de API:
 * los devuelve en `{ error }`. `sendEmail` normaliza ese caso, y también
 * cualquier excepción (p. ej. al renderizar la plantilla), a `{ ok: false }`.
 * Nunca lanza: quien llama decide si un correo fallido cambia su respuesta.
 */
export type EmailResult = { ok: true } | { ok: false; error: string };

/** Archivo adjunto en texto (p. ej. un .ics). */
export type EmailAttachment = { filename: string; content: string };

const sendEmail = async (payload: {
  to: string;
  subject: string;
  react: React.ReactElement;
  attachments?: EmailAttachment[];
  devLogContext?: Record<string, any>;
}): Promise<EmailResult> => {
  if (shouldBypassEmail) {
    console.log("\n==================================================");
    console.log(`📧 [DEV MODE] Email Notification Bypassed`);
    console.log(`To:      ${payload.to}`);
    console.log(`Subject: ${payload.subject}`);
    if (payload.devLogContext) {
      console.log("Context Details:");
      for (const [key, value] of Object.entries(payload.devLogContext)) {
        console.log(`  - ${key}: ${value}`);
      }
    }
    for (const attachment of payload.attachments ?? []) {
      console.log(`Attachment: ${attachment.filename} (${attachment.content.length} chars)`);
    }
    console.log("==================================================\n");
    return { ok: true };
  }

  try {
    const { error } = await resend.emails.send({
      from: "Notificaciones Tuto-U <notifications@tutou.app>",
      to: payload.to,
      subject: payload.subject,
      react: payload.react,
      ...(payload.attachments?.length ? { attachments: payload.attachments } : {}),
    });

    if (error) {
      console.error("[mail] Resend devolvió un error", {
        subject: payload.subject,
        error,
        context: payload.devLogContext,
      });
      return { ok: false, error: error.message ?? String(error) };
    }

    return { ok: true };
  } catch (err) {
    console.error("[mail] Falló el envío del correo", {
      subject: payload.subject,
      error: err,
      context: payload.devLogContext,
    });
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
};

export const newSessionTutorNotificationEmail = async (email: string, firstname: string | null, topic: string, dateString:string) => {
  const date = new Date(dateString)
  // Use Intl.DateTimeFormat to format the date
  const formattedDate = date.toLocaleString('es-US', {
    timeZone: APP_TIME_ZONE, // Specify the desired timezone
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const formattedTime = date.toLocaleString('en-US', {
    timeZone: APP_TIME_ZONE, // Specify the desired timezone
    hour: 'numeric',
    minute: 'numeric',
    hour12: true, // Use 12-hour format
    timeZoneName: 'long',
  }); 
  
  return sendEmail({
    to: email,
    subject: `Tutoría solicitada (${capitalizeFirstLetter(formattedDate)})`,
    react: SessionRequestEmail({tutorName: firstname, sessionDate: capitalizeFirstLetter(formattedDate), sessionTime: formattedTime, topic}),
    devLogContext: {
      tutorName: firstname,
      sessionDate: capitalizeFirstLetter(formattedDate),
      sessionTime: formattedTime,
      topic,
    },
  });
};

export const sessionResponseNotificationEmail = async (
  email: string,
  tutorName: string | null,
  topic: string,
  date: Date,
  studentName: string,
  response: string,
  // Lugar confirmado o enlace de la videollamada, solo cuando se acepta.
  details: { place?: string; meetingUrl?: string } = {},
  // El .ics de la sesión aceptada.
  attachments: EmailAttachment[] = []
) => {
  // Use Intl.DateTimeFormat to format the date
  const formattedDate = date.toLocaleString('es-US', {
    timeZone: APP_TIME_ZONE, // Specify the desired timezone
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const formattedTime = date.toLocaleString('en-US', {
    timeZone: APP_TIME_ZONE, // Specify the desired timezone
    hour: 'numeric',
    minute: 'numeric',
    hour12: true, // Use 12-hour format
    timeZoneName: 'long',
  }); 
  
  return sendEmail({
    to: email,
    subject: `Tutoría ${response === "accepted" ? "aceptada" : "rechazada"}`,
    react: SessionResponseEmail({tutorName, studentName, sessionDate: capitalizeFirstLetter(formattedDate), sessionTime: formattedTime, topic, response, place: details.place, meetingUrl: details.meetingUrl}),
    attachments,
    devLogContext: {
      tutorName,
      studentName,
      sessionDate: capitalizeFirstLetter(formattedDate),
      sessionTime: formattedTime,
      topic,
      response,
      place: details.place,
      meetingUrl: details.meetingUrl,
    },
  });
};

/**
 * Aviso de cancelación al otro participante. `sessionDate` es la fecha de la
 * sesión cancelada (no la de la cancelación), en hora de Ecuador.
 */
export const sessionCancelNotificationEmail = async (
  email: string,
  userName: string,
  sessionDate: Date,
  details: { courseName?: string; canceledBy?: string } = {}
) => {
  const sessionDateTime = formatAppDateTime(sessionDate);
  const { courseName, canceledBy } = details;

  return sendEmail({
    to: email,
    subject: courseName ? `Tutoría cancelada: ${courseName}` : "Tutoría cancelada",
    react: SessionCancelEmail({ userName, courseName, sessionDateTime, canceledBy }),
    devLogContext: {
      userName,
      courseName,
      sessionDateTime,
      canceledBy,
    },
  });
};

export const sendPasswordResetEmail = async (
  email: string,
  token: string,
  userName: string,
  domain: string
) => {
  const resetLink = `${domain}/auth/new-password?token=${token}`;

  return sendEmail({
    to: email,
    subject: "Restablece tu contraseña",
    react: PasswordResetEmail({ resetLink, userName }),
    devLogContext: {
      userName,
      resetLink,
    },
  });
};

export const sendVerificationCodeEmail = async (
  email: string,
  code: string,
  userName: string
) => {
  return sendEmail({
    to: email,
    subject: "Verifica tu correo de Tuto-U",
    react: VerificationCodeEmail({ code, userName }),
    // El código en texto plano acá es intencional: es lo único que hace
    // usable el flujo de verificación en desarrollo sin enviar correos reales.
    devLogContext: {
      userName,
      code,
      expiraEnMinutos: 15,
    },
  });
};