import { describe, it, expect, vi, beforeEach } from "vitest";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

import { renderToStaticMarkup } from "react-dom/server";
import {
  newSessionTutorNotificationEmail,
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
