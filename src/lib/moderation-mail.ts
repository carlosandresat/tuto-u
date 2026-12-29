import ReportReviewedEmail from "@/components/email-templates/report-reviewed-email";
import { sendEmail, type EmailResult } from "@/lib/mail";

/**
 * Avisa a quien reportó de que su reporte fue revisado. A propósito no recibe el
 * resultado, la nota ni la tutoría: el correo no debe revelarlos.
 */
export const sendReportReviewedEmail = (email: string, userName: string): Promise<EmailResult> =>
  sendEmail({
    to: email,
    subject: "Revisamos tu reporte",
    react: ReportReviewedEmail({ userName }),
    devLogContext: { userName },
  });
