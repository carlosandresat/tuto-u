import OpenSessionCanceledEmail from "@/components/email-templates/open-session-canceled-email";
import OpenSessionJoinedEmail from "@/components/email-templates/open-session-joined-email";
import {
  APP_TIME_ZONE_LABEL,
  formatAppClock,
  formatAppDateTime,
  formatAppWeekdayDate,
} from "@/lib/app-time";
import { buildSessionIcs, openSessionIcsFilename, openSessionIcsUid } from "@/lib/ics";
import { sendEmail, sendEmails, type EmailResult } from "@/lib/mail";
import { formatPricePerPerson } from "@/lib/open-session-rules";
import { formatDurationShort } from "@/lib/slot-groups";
import { capitalizeFirstLetter } from "@/lib/utils";

type OpenSessionSummary = {
  id: number;
  courseName: string;
  tutorName: string;
  startsAt: Date;
};

/**
 * Confirma la inscripción a quien se unió, con el evento para su calendario. Al
 * tutor no se le escribe por cada inscripción: la ve en su inicio.
 */
export const sendOpenSessionJoinedEmail = (
  student: { email: string; name: string },
  session: OpenSessionSummary & {
    duration: number;
    price: number;
    topic: string;
    online: boolean;
    place: string | null;
    meetingUrl: string | null;
  }
): Promise<EmailResult> =>
  sendEmail({
    to: student.email,
    subject: `Te uniste a una tutoría abierta: ${session.courseName}`,
    react: OpenSessionJoinedEmail({
      studentName: student.name,
      tutorName: session.tutorName,
      courseName: session.courseName,
      topic: session.topic,
      sessionDate: capitalizeFirstLetter(formatAppWeekdayDate(session.startsAt)),
      sessionTime: `${formatAppClock(session.startsAt)} - ${APP_TIME_ZONE_LABEL}`,
      duration: formatDurationShort(session.duration),
      price: formatPricePerPerson(session.price),
      place: session.place,
      meetingUrl: session.meetingUrl,
    }),
    attachments: [
      {
        filename: openSessionIcsFilename(session.id),
        content: buildSessionIcs({
          uid: openSessionIcsUid(session.id),
          start: session.startsAt,
          durationMinutes: session.duration,
          courseName: session.courseName,
          withName: session.tutorName,
          topic: session.topic,
          online: session.online,
          place: session.place,
          meetingUrl: session.meetingUrl,
        }),
      },
    ],
    devLogContext: { openSessionId: session.id },
  });

/** Avisa a cada inscrito, por separado, de que se canceló. No dice por qué si nadie lo escribió. */
export const sendOpenSessionCanceledEmails = (
  students: { email: string; name: string }[],
  session: OpenSessionSummary & { reason: string | null; canceledBy: "tutor" | "admin" }
): Promise<EmailResult> =>
  sendEmails(
    students.map((student) => ({
      to: student.email,
      subject: `Tutoría abierta cancelada: ${session.courseName}`,
      react: OpenSessionCanceledEmail({
        studentName: student.name,
        tutorName: session.tutorName,
        courseName: session.courseName,
        sessionDateTime: formatAppDateTime(session.startsAt),
        reason: session.reason,
        canceledBy: session.canceledBy,
      }),
      devLogContext: { openSessionId: session.id },
    }))
  );
