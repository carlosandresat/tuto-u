import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn() },
    passwordResetToken: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/mail", () => ({
  sendPasswordResetEmail: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ host: "tutou.app" })),
}));

// after() de Next corre el callback después de responder. Aquí se guarda para
// correrlo a mano y poder comprobar qué pasa antes y después de la respuesta.
const pendingAfter: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({
  after: vi.fn((callback: () => Promise<void>) => {
    pendingAfter.push(callback);
  }),
}));

import { headers } from "next/headers";
import { db } from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/mail";
import { reset } from "@/actions/reset";
import {
  PASSWORD_RESET_COOLDOWN_MS,
  PASSWORD_RESET_MAX_SENDS_PER_WINDOW,
  PASSWORD_RESET_SEND_WINDOW_MS,
  RESET_REQUESTED_MESSAGE,
  generatePasswordResetToken,
} from "@/lib/tokens";

const EMAIL = "ana.lopez@yachaytech.edu.ec";

const runAfter = async () => {
  while (pendingAfter.length) {
    await pendingAfter.shift()!();
  }
};

const existingRow = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "t1",
    email: EMAIL,
    token: "viejo",
    expires: new Date(),
    lastSentAt: new Date(Date.now() - 10 * PASSWORD_RESET_COOLDOWN_MS),
    sendCount: 1,
    windowStartedAt: new Date(Date.now() - 60 * 1000),
    ...overrides,
  }) as any;

describe("actions/reset", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    pendingAfter.length = 0;
    vi.mocked(headers).mockResolvedValue(new Headers({ host: "tutou.app" }) as any);
    vi.mocked(sendPasswordResetEmail).mockResolvedValue({ ok: true });
    vi.mocked(db.passwordResetToken.updateMany).mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("debería responder lo mismo cuando la cuenta existe y cuando no", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValueOnce({ id: "u1", firstname: "Ana" } as any);
    const withAccount = await reset({ email: EMAIL });
    await runAfter();

    vi.mocked(db.user.findUnique).mockResolvedValueOnce(null);
    const withoutAccount = await reset({ email: "nadie@yachaytech.edu.ec" });
    await runAfter();

    expect(withAccount).toEqual({ success: RESET_REQUESTED_MESSAGE });
    expect(withoutAccount).toEqual(withAccount);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
  });

  it("debería responder ANTES de buscar la cuenta o llamar a Resend", async () => {
    // Si la búsqueda o el envío ocurrieran antes de responder, una cuenta
    // real tardaría más que una inexistente y el tiempo la delataría.
    const result = await reset({ email: EMAIL });

    expect(result).toEqual({ success: RESET_REQUESTED_MESSAGE });
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(pendingAfter).toHaveLength(1);
  });

  it.each([
    ["production", "malicioso.example", "https://tutou.app"],
    ["preview", "tuto-u-rama.vercel.app", "https://tuto-u-rama.vercel.app"],
    ["", "localhost:3000", "http://localhost:3000"],
  ])("con VERCEL_ENV '%s' y Host %s el enlace debería ir a %s", async (env, host, origin) => {
    vi.stubEnv("VERCEL_ENV", env);
    vi.mocked(headers).mockResolvedValue(new Headers({ host }) as any);
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1", firstname: "Ana" } as any);
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(null);

    await reset({ email: EMAIL });
    await runAfter();

    expect(vi.mocked(sendPasswordResetEmail).mock.calls[0][3]).toBe(origin);
  });

  it("debería enviar el enlace con el token nuevo y el dominio de la petición", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1", firstname: "Ana" } as any);
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(null);

    await reset({ email: EMAIL });
    await runAfter();

    const created = vi.mocked(db.passwordResetToken.create).mock.calls[0][0].data;
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(
      EMAIL,
      created.token,
      "Ana",
      "https://tutou.app"
    );
  });

  it("debería responder lo mismo y no enviar nada cuando está en espera", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({ id: "u1", firstname: "Ana" } as any);
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(
      existingRow({ lastSentAt: new Date() })
    );
    vi.mocked(db.passwordResetToken.updateMany).mockResolvedValue({ count: 0 });

    const result = await reset({ email: EMAIL });
    await runAfter();

    expect(result).toEqual({ success: RESET_REQUESTED_MESSAGE });
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("debería responder lo mismo cuando falla el envío o la base de datos", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValueOnce({ id: "u1", firstname: "Ana" } as any);
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(null);
    vi.mocked(sendPasswordResetEmail).mockResolvedValue({ ok: false, error: "Resend caído" });
    const mailFailed = await reset({ email: EMAIL });
    await runAfter();

    vi.mocked(db.user.findUnique).mockRejectedValueOnce(new Error("db caída"));
    const dbFailed = await reset({ email: EMAIL });
    await expect(runAfter()).resolves.toBeUndefined();

    expect(mailFailed).toEqual({ success: RESET_REQUESTED_MESSAGE });
    expect(dbFailed).toEqual({ success: RESET_REQUESTED_MESSAGE });
  });

  it("debería rechazar un correo inválido sin programar nada", async () => {
    const result = await reset({ email: "no-es-un-correo" });

    expect(result).toEqual({ error: "Correo inválido" });
    expect(pendingAfter).toHaveLength(0);
  });
});

describe("lib/tokens - generatePasswordResetToken", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("debería crear la fila con el correo en minúsculas cuando no hay una previa", async () => {
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(null);

    const result = await generatePasswordResetToken("  Ana.Lopez@YachayTech.edu.ec ");

    expect(result).toMatchObject({ ok: true, email: EMAIL });
    expect(db.passwordResetToken.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: EMAIL } })
    );
    expect(db.passwordResetToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: EMAIL, sendCount: 1 }),
    });
  });

  it("debería reescribir la fila existente, sin borrarla, para no reiniciar el contador", async () => {
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(existingRow({ sendCount: 3 }));
    vi.mocked(db.passwordResetToken.updateMany)
      .mockResolvedValueOnce({ count: 0 }) // la ventana no venció
      .mockResolvedValueOnce({ count: 1 }); // queda cupo

    const result = await generatePasswordResetToken(EMAIL);

    expect(result).toMatchObject({ ok: true });
    expect(db.passwordResetToken.create).not.toHaveBeenCalled();
    const secondUpdate = vi.mocked(db.passwordResetToken.updateMany).mock.calls[1][0];
    expect(secondUpdate.where).toMatchObject({
      id: "t1",
      sendCount: { lt: PASSWORD_RESET_MAX_SENDS_PER_WINDOW },
    });
    expect(secondUpdate.data).toMatchObject({ sendCount: { increment: 1 } });
  });

  it("debería reiniciar el contador cuando la ventana venció", async () => {
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(
      existingRow({
        sendCount: PASSWORD_RESET_MAX_SENDS_PER_WINDOW,
        windowStartedAt: new Date(Date.now() - 2 * PASSWORD_RESET_SEND_WINDOW_MS),
      })
    );
    vi.mocked(db.passwordResetToken.updateMany).mockResolvedValueOnce({ count: 1 });

    const result = await generatePasswordResetToken(EMAIL);

    expect(result).toMatchObject({ ok: true });
    const firstUpdate = vi.mocked(db.passwordResetToken.updateMany).mock.calls[0][0];
    expect(firstUpdate.data).toMatchObject({ sendCount: 1 });
  });

  it("debería devolver cooldown cuando el último envío fue hace menos de un minuto", async () => {
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(
      existingRow({ lastSentAt: new Date() })
    );
    vi.mocked(db.passwordResetToken.updateMany).mockResolvedValue({ count: 0 });

    expect(await generatePasswordResetToken(EMAIL)).toEqual({ ok: false, reason: "cooldown" });
    expect(db.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it("debería devolver send_limit cuando se agotó el cupo de la ventana", async () => {
    vi.mocked(db.passwordResetToken.findFirst).mockResolvedValue(
      existingRow({ sendCount: PASSWORD_RESET_MAX_SENDS_PER_WINDOW })
    );
    vi.mocked(db.passwordResetToken.updateMany).mockResolvedValue({ count: 0 });

    expect(await generatePasswordResetToken(EMAIL)).toEqual({ ok: false, reason: "send_limit" });
    expect(db.passwordResetToken.create).not.toHaveBeenCalled();
  });
});
