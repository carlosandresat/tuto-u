
import { Resend } from "resend";
import { capitalizeFirstLetter } from "@/lib/utils"
import { APP_TIME_ZONE, APP_TIME_ZONE_LABEL, formatAppClock, formatAppDateTime } from "@/lib/app-time"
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

export type EmailPayload = {
  to: string;
  subject: string;
  react: React.ReactElement;
  attachments?: EmailAttachment[];
  devLogContext?: Record<string, any>;
};

const EMAIL_FROM = "Notificaciones Tuto-U <notifications@tutou.app>";

export const sendEmail = async (payload: EmailPayload): Promise<EmailResult> => {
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
      from: EMAIL_FROM,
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

/** Máximo de correos que Resend acepta en un lote. */
const EMAIL_BATCH_SIZE = 100;

/**
 * Envía varios correos, uno por persona, en una sola petición a Resend: uno por
 * uno se superaría su límite de peticiones por segundo. Los lotes no admiten
 * adjuntos. Como `sendEmail`, nunca lanza; si un lote falla, no salió ninguno de
 * los suyos.
 */
export const sendEmails = async (
  payloads: Omit<EmailPayload, "attachments">[]
): Promise<EmailResult> => {
  if (shouldBypassEmail) {
    for (const payload of payloads) await sendEmail(payload);
    return { ok: true };
  }

  let failure: string | null = null;
  for (let i = 0; i < payloads.length; i += EMAIL_BATCH_SIZE) {
    const batch = payloads.slice(i, i + EMAIL_BATCH_SIZE);
    try {
      const { error } = await resend.batch.send(
        batch.map(({ to, subject, react }) => ({ from: EMAIL_FROM, to, subject, react }))
      );
      if (error) failure = error.message ?? String(error);
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }
  }
  if (failure === null) return { ok: true };

  console.error("[mail] Falló un envío en lote", { count: payloads.length, error: failure });
  return { ok: false, error: failure };
};

/** "16:00 - Hora de Ecuador (UTC-5)" */
const formatSessionTime = (date: Date) => `${formatAppClock(date)} - ${APP_TIME_ZONE_LABEL}`;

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
  const formattedTime = formatSessionTime(date);
  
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
  const formattedTime = formatSessionTime(date);
  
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
 * sesión cancelada (no la de la cancelación), en hora de Ecuador. El motivo es
 * texto libre: va en el correo, pero no en los registros.
 */
export const sessionCancelNotificationEmail = async (
  email: string,
  userName: string,
  sessionDate: Date,
  details: { courseName?: string; canceledBy?: string; reason?: string | null } = {}
) => {
  const sessionDateTime = formatAppDateTime(sessionDate);
  const { courseName, canceledBy, reason } = details;

  return sendEmail({
    to: email,
    subject: courseName ? `Tutoría cancelada: ${courseName}` : "Tutoría cancelada",
    react: SessionCancelEmail({ userName, courseName, sessionDateTime, canceledBy, reason }),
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