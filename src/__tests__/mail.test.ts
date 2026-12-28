import { describe, it, expect, vi, beforeEach } from "vitest";

const { sendMock, batchMock } = vi.hoisted(() => ({ sendMock: vi.fn(), batchMock: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
    batch = { send: batchMock };
  },
}));

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  newSessionTutorNotificationEmail,
  sendEmails,
  sendVerificationCodeEmail,
  sessionCancelNotificationEmail,
  sessionResponseNotificationEmail,
} from "@/lib/mail";

describe("sendEmail (vía los helpers de mail.ts)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("debería devolver ok cuando Resend acepta el correo", async () => {
    sendMock.mockResolvedValue({ data: { id: "abc" }, error: null });

    const result = await sendVerificationCodeEmail("ana@yachaytech.edu.ec", "123456", "Ana");

    expect(result).toEqual({ ok: true });
    expect(sendMock).toHaveBeenCalledOnce();
  });

  it("debería devolver el error cuando Resend responde con { error } sin lanzar", async () => {
    sendMock.mockResolvedValue({
      data: null,
      error: { name: "application_error", message: "Límite de envío" },
    });

    const result = await sendVerificationCodeEmail("ana@yachaytech.edu.ec", "123456", "Ana");

    expect(result).toEqual({ ok: false, error: "Límite de envío" });
    expect(console.error).toHaveBeenCalled();
  });

  it("debería convertir una excepción en { ok: false } en lugar de lanzar", async () => {
    sendMock.mockRejectedValue(new Error("Fallo al renderizar"));

    const result = await sessionCancelNotificationEmail(
      "ana@yachaytech.edu.ec",
      "Ana",
      new Date("2026-11-10T15:00:00Z")
    );

    expect(result).toEqual({ ok: false, error: "Fallo al renderizar" });
  });

  it("debería incluir el motivo de la cancelación solo si lo hay, escapado", async () => {
    sendMock.mockResolvedValue({ data: { id: "abc" }, error: null });
    const date = new Date("2026-11-10T15:00:00Z");

    await sessionCancelNotificationEmail("ana@yachaytech.edu.ec", "Ana", date, {
      canceledBy: "Tito Tutor",
      reason: "Tengo <b>examen</b>",
    });
    await sessionCancelNotificationEmail("ana@yachaytech.edu.ec", "Ana", date, { reason: null });

    const [withReason, without] = sendMock.mock.calls.map(([email]) =>
      renderToStaticMarkup(email.react)
    );
    expect(withReason).toContain("<strong>Motivo:</strong> Tengo &lt;b&gt;examen&lt;/b&gt;");
    expect(without).not.toContain("Motivo");
  });

  it("no debería escribir el motivo en los registros si el envío falla", async () => {
    sendMock.mockResolvedValue({ data: null, error: { message: "Límite de envío" } });

    await sessionCancelNotificationEmail("ana@yachaytech.edu.ec", "Ana", new Date(), {
      reason: "TEXTO-PRIVADO",
    });

    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("TEXTO-PRIVADO");
  });

  it.each([
    [
      "la solicitud",
      () =>
        newSessionTutorNotificationEmail("tito@yachaytech.edu.ec", "Tito", "Integrales", "2026-12-18T01:00:00.000Z"),
    ],
    [
      "la respuesta",
      () =>
        sessionResponseNotificationEmail(
          "ana@yachaytech.edu.ec",
          "Tito",
          "Integrales",
          new Date("2026-12-18T01:00:00.000Z"),
          "Ana",
          "accepted"
        ),
    ],
  ])("debería escribir en el correo de %s la hora de Ecuador en 24 h", async (_caso, send) => {
    sendMock.mockResolvedValue({ data: { id: "abc" }, error: null });

    await send();

    // 01:00 UTC del viernes 18 = 20:00 del jueves 17 en Ecuador.
    const html = renderToStaticMarkup(sendMock.mock.calls[0][0].react);
    expect(html).toContain("</strong> 20:00 - Hora de Ecuador (UTC-5)<");
    expect(html).toContain("Jueves, 17 de diciembre de 2026");
  });

  it("debería decirle al tutor hasta cuándo puede responder la solicitud", async () => {
    sendMock.mockResolvedValue({ data: { id: "abc" }, error: null });

    await newSessionTutorNotificationEmail("tito@yachaytech.edu.ec", "Tito", "Integrales", "2026-12-18T01:00:00.000Z");

    const html = renderToStaticMarkup(sendMock.mock.calls[0][0].react);
    expect(html).toContain("Puedes responder hasta <strong>1 hora antes</strong> de la tutoría.");
  });

  it("debería mandar los adjuntos solo cuando hay alguno", async () => {
    sendMock.mockResolvedValue({ data: { id: "abc" }, error: null });
    const date = new Date("2026-12-17T21:00:00Z");
    const ics = { filename: "tutoria-7.ics", content: "BEGIN:VCALENDAR" };

    await sessionResponseNotificationEmail("ana@yachaytech.edu.ec", "Tito", "Integrales", date, "Ana", "accepted", { place: "Biblioteca" }, [ics]);
    await sessionResponseNotificationEmail("ana@yachaytech.edu.ec", "Tito", "Integrales", date, "Ana", "rejected");

    expect(sendMock.mock.calls[0][0].attachments).toEqual([ics]);
    expect(sendMock.mock.calls[1][0]).not.toHaveProperty("attachments");
  });
});

describe("sendEmails", () => {
  const payloads = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      to: `persona${i}@yachaytech.edu.ec`,
      subject: "Tutoría cancelada",
      react: createElement("p", null, "Hola"),
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    batchMock.mockResolvedValue({ data: { data: [] }, error: null });
  });

  it("debería mandar un correo por persona en una sola petición", async () => {
    expect(await sendEmails(payloads(40))).toEqual({ ok: true });

    expect(sendMock).not.toHaveBeenCalled();
    expect(batchMock).toHaveBeenCalledOnce();
    // Un destinatario por correo: nadie ve la dirección de los demás.
    expect(batchMock.mock.calls[0][0].map((email: { to: string }) => email.to)).toEqual(
      payloads(40).map(({ to }) => to)
    );
  });

  it("debería partir en lotes de 100 y seguir si uno falla", async () => {
    batchMock.mockResolvedValueOnce({ data: null, error: { message: "Límite de envío" } });
    batchMock.mockRejectedValueOnce(new Error("Sin red"));

    expect(await sendEmails(payloads(250))).toEqual({ ok: false, error: "Sin red" });

    expect(batchMock.mock.calls.map(([batch]) => batch.length)).toEqual([100, 100, 50]);
  });

  it("no debería llamar a Resend sin destinatarios", async () => {
    expect(await sendEmails([])).toEqual({ ok: true });
    expect(batchMock).not.toHaveBeenCalled();
  });
});
