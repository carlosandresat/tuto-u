import { describe, it, expect, vi, beforeEach } from "vitest";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

import { sendVerificationCodeEmail, sessionCancelNotificationEmail } from "@/lib/mail";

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
});
