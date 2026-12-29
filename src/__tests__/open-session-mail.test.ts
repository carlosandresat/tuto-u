import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mail", () => ({
  sendEmail: vi.fn(async () => ({ ok: true })),
  sendEmails: vi.fn(async () => ({ ok: true })),
}));

import { renderToStaticMarkup } from "react-dom/server";
import { sendEmail, sendEmails } from "@/lib/mail";
import { sendOpenSessionCanceledEmails, sendOpenSessionJoinedEmail } from "@/lib/open-session-mail";

const summary = {
  id: 7,
  courseName: "Cálculo 1",
  tutorName: "Ana Pérez",
  // Jueves 17 de diciembre de 2026, 16:00 en Ecuador.
  startsAt: new Date("2026-12-17T21:00:00.000Z"),
};
const ana = { email: "uno@yachaytech.edu.ec", name: "Estudiante Uno" };
const beto = { email: "dos@yachaytech.edu.ec", name: "Estudiante Dos" };

beforeEach(() => vi.clearAllMocks());

describe("correo al unirse", () => {
  const send = async (overrides = {}) => {
    await sendOpenSessionJoinedEmail(ana, {
      ...summary,
      duration: 90,
      price: 2.5,
      topic: "Integrales",
      online: false,
      place: "Biblioteca",
      meetingUrl: null,
      ...overrides,
    });
    const payload = vi.mocked(sendEmail).mock.calls[0][0];
    return { payload, html: renderToStaticMarkup(payload.react) };
  };

  it("debería decir cuándo, dónde y cuánto cuesta, y adjuntar el evento", async () => {
    const { payload, html } = await send();

    expect(payload.to).toBe(ana.email);
    for (const text of [
      "Jueves 17 de diciembre",
      "16:00 - Hora de Ecuador",
      "1,5 h",
      "Biblioteca",
      "$2.50 por persona",
    ]) {
      expect(html).toContain(text);
    }
    expect(payload.attachments).toEqual([
      {
        filename: "tutoria-abierta-7.ics",
        content: expect.stringContaining("UID:open-session-7@tutou.app"),
      },
    ]);
  });

  it("debería llevar el enlace si es online", async () => {
    const { html } = await send({ online: true, place: null, meetingUrl: "https://meet.example/a" });
    expect(html).toContain('href="https://meet.example/a"');
    expect(html).not.toContain("Lugar:");
  });
});

describe("correo al cancelar", () => {
  it("debería escribir a cada inscrito por separado, sin nombrar a los demás", async () => {
    await sendOpenSessionCanceledEmails([ana, beto], {
      ...summary,
      reason: "Estoy enferma",
      canceledBy: "tutor",
    });

    const payloads = vi.mocked(sendEmails).mock.calls[0][0];
    expect(payloads.map(({ to }) => to)).toEqual([ana.email, beto.email]);
    const [toAna] = payloads.map(({ react }) => renderToStaticMarkup(react));
    expect(toAna).toContain("Estoy enferma");
    // El separador entre fecha y hora depende de la versión de ICU.
    expect(toAna).toMatch(/17 de diciembre de 2026.{1,8}16:00/);
    expect(toAna).not.toContain(beto.name);
    expect(toAna).not.toContain(beto.email);
  });

  it("no debería atribuirle al tutor lo que canceló un administrador", async () => {
    await sendOpenSessionCanceledEmails([ana], { ...summary, reason: null, canceledBy: "admin" });
    const [{ react }] = vi.mocked(sendEmails).mock.calls[0][0];
    const html = renderToStaticMarkup(react);
    expect(html).toContain("El equipo de Tuto-U canceló");
    expect(html).not.toContain("</strong> canceló");
    expect(html).not.toMatch(/suspen/i);
  });

  it("no debería mostrar un motivo que no se escribió", async () => {
    await sendOpenSessionCanceledEmails([ana], { ...summary, reason: null, canceledBy: "tutor" });
    const [{ react }] = vi.mocked(sendEmails).mock.calls[0][0];
    expect(renderToStaticMarkup(react)).not.toContain("Motivo");
  });
});
