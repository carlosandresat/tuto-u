import NewReportEmail from "@/components/email-templates/new-report-email";
import { getAdminEmailSet } from "@/lib/admin";
import { sendEmails, type EmailResult } from "@/lib/mail";

const REPORTS_URL = "https://tutou.app/admin/reports";

/**
 * Avisa a los administradores de que llegó un reporte. Nunca lanza: el reporte ya
 * está guardado, así que quien llama registra el fallo y responde igual.
 */
export const notifyAdminsOfNewReport = (): Promise<EmailResult> =>
  sendEmails(
    Array.from(getAdminEmailSet(), (to) => ({
      to,
      subject: "Nuevo reporte en Tuto-U",
      react: NewReportEmail({ reportsUrl: REPORTS_URL }),
    }))
  );
