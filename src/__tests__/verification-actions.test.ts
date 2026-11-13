import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@/lib/db", () => {
  return {
    db: {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    },
  };
});

vi.mock("@/auth", () => ({
  signIn: vi.fn(),
}));

// login.ts importa AuthError directamente del paquete next-auth (no de
// @/auth). El paquete real carga next/server internamente, que no existe
// bajo el entorno "node" de vitest -- se mockea con una clase mínima que
// preserva el `instanceof` que login.ts usa en su catch.
vi.mock("next-auth", () => {
  class AuthError extends Error {
    type: string;
    constructor(type: string) {
      super(type);
      this.type = type;
    }
  }
  return { AuthError };
});

vi.mock("@/lib/user-identity", () => ({
  resolveUserIdentity: vi.fn(),
}));

// Se conservan los helpers puros reales (issueFailureMessage y el texto de
// fallo de envío) para que las pruebas comparen los mensajes que ve el usuario.
vi.mock("@/lib/verification-code", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verification-code")>()),
  issueVerificationCode: vi.fn(),
  verifyVerificationCode: vi.fn(),
}));

vi.mock("@/lib/mail", () => ({
  sendVerificationCodeEmail: vi.fn(),
}));

vi.mock("@/lib/verification-cookie", () => ({
  setPendingVerificationEmail: vi.fn(),
  getPendingVerificationEmail: vi.fn(),
  clearPendingVerificationEmail: vi.fn(),
}));

import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { signIn } from "@/auth";
import { resolveUserIdentity } from "@/lib/user-identity";
import { issueVerificationCode } from "@/lib/verification-code";
import { sendVerificationCodeEmail } from "@/lib/mail";
import {
  getPendingVerificationEmail,
  setPendingVerificationEmail,
} from "@/lib/verification-cookie";
import { login, register } from "@/actions/login";
import { resendVerificationCode } from "@/actions/verification";

const YACHAY_EMAIL = "juan.perez@yachaytech.edu.ec";

describe("actions/login - verificación de correo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.EMAIL_VERIFICATION_ENFORCED = "true";
    vi.mocked(sendVerificationCodeEmail).mockResolvedValue({ ok: true });
  });

  describe("login", () => {
    it("debería enviar un código y devolver verificationRequired cuando la contraseña es correcta y la cuenta no está verificada", async () => {
      const passwordHash = await bcrypt.hash("password123", 10);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        password: passwordHash,
        emailVerified: null,
      } as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: true,
        code: "123456",
        expires: new Date(),
      });

      const result = await login({ email: YACHAY_EMAIL, password: "password123" });

      expect(result).toEqual({
        verificationRequired: true,
        success: "Debes verificar tu correo. Te enviamos un código de 6 dígitos.",
      });
      expect(setPendingVerificationEmail).toHaveBeenCalledWith(YACHAY_EMAIL);
      expect(sendVerificationCodeEmail).toHaveBeenCalledTimes(1);
      expect(sendVerificationCodeEmail).toHaveBeenCalledWith(YACHAY_EMAIL, "123456", "Juan");
      expect(signIn).not.toHaveBeenCalled();
    });

    it("NO debería enviar ningún código ni fijar la cookie cuando la contraseña es incorrecta, aunque la cuenta no esté verificada", async () => {
      // Esta es la prueba de regresión más importante del cambio: sin el
      // orden correcto de chequeos, este endpoint sería un oráculo de
      // enumeración de correos Y una bomba de correo (cualquiera podría
      // hacer POST con un correo ajeno y forzar el envío de un código).
      const passwordHash = await bcrypt.hash("la-contraseña-correcta", 10);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        password: passwordHash,
        emailVerified: null,
      } as any);

      await login({ email: YACHAY_EMAIL, password: "contraseña-incorrecta" });

      expect(issueVerificationCode).not.toHaveBeenCalled();
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
      expect(setPendingVerificationEmail).not.toHaveBeenCalled();
      // La contraseña incorrecta cae al flujo normal de signIn, que
      // authorize() rechazará con el mismo mensaje genérico que una cuenta
      // inexistente -- sin revelar que el correo sí existe pero no está
      // verificado.
      expect(signIn).toHaveBeenCalledTimes(1);
    });

    it("NO debería enviar ningún código cuando el correo no está registrado", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);

      await login({ email: "nadie@yachaytech.edu.ec", password: "cualquiera" });

      expect(issueVerificationCode).not.toHaveBeenCalled();
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
      expect(setPendingVerificationEmail).not.toHaveBeenCalled();
      expect(signIn).toHaveBeenCalledTimes(1);
    });

    it("debería ir directo a signIn cuando la cuenta ya está verificada", async () => {
      const passwordHash = await bcrypt.hash("password123", 10);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        password: passwordHash,
        emailVerified: new Date(),
      } as any);

      await login({ email: YACHAY_EMAIL, password: "password123" });

      expect(issueVerificationCode).not.toHaveBeenCalled();
      expect(signIn).toHaveBeenCalledTimes(1);
    });

    it("debería omitir el chequeo de verificación cuando EMAIL_VERIFICATION_ENFORCED es false", async () => {
      process.env.EMAIL_VERIFICATION_ENFORCED = "false";

      await login({ email: YACHAY_EMAIL, password: "password123" });

      expect(db.user.findUnique).not.toHaveBeenCalled();
      expect(signIn).toHaveBeenCalledTimes(1);
    });

    describe("cuando no se envía el código", () => {
      const mockUnverifiedUser = async () => {
        const passwordHash = await bcrypt.hash("password123", 10);
        vi.mocked(db.user.findUnique).mockResolvedValue({
          id: "u1",
          email: YACHAY_EMAIL,
          firstname: "Juan",
          password: passwordHash,
          emailVerified: null,
        } as any);
      };

      it("NO debería decir que envió un código cuando hay espera, ni enviar correo", async () => {
        await mockUnverifiedUser();
        vi.mocked(issueVerificationCode).mockResolvedValue({
          ok: false,
          reason: "cooldown",
          retryAfterSeconds: 42,
        });

        const result = await login({ email: YACHAY_EMAIL, password: "password123" });

        expect(result).toEqual({
          verificationRequired: true,
          success:
            "Debes verificar tu correo. Espera 42 segundos antes de solicitar otro código.",
        });
        expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
        expect(signIn).not.toHaveBeenCalled();
      });

      it("NO debería decir que envió un código cuando se agotó el cupo", async () => {
        await mockUnverifiedUser();
        vi.mocked(issueVerificationCode).mockResolvedValue({
          ok: false,
          reason: "send_limit",
        });

        const result = await login({ email: YACHAY_EMAIL, password: "password123" });

        expect(result).toEqual({
          verificationRequired: true,
          success:
            "Debes verificar tu correo. Has solicitado demasiados códigos. Inténtalo más tarde.",
        });
        expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
      });

      it("NO debería decir que envió un código cuando el correo falla", async () => {
        await mockUnverifiedUser();
        vi.mocked(issueVerificationCode).mockResolvedValue({
          ok: true,
          code: "123456",
          expires: new Date(),
        });
        vi.mocked(sendVerificationCodeEmail).mockResolvedValue({
          ok: false,
          error: "Resend caído",
        });

        const result = await login({ email: YACHAY_EMAIL, password: "password123" });

        expect(result).toEqual({
          verificationRequired: true,
          success:
            "Debes verificar tu correo. Hubo un error al enviar el correo. Por favor inténtalo de nuevo.",
        });
      });
    });
  });

  describe("register", () => {
    it('debería devolver un mensaje distinto de "Email ya registrado" cuando el envío del código de verificación falla', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);
      vi.mocked(resolveUserIdentity).mockResolvedValue({
        universityId: "uni1",
        username: "juan.perez",
      });
      vi.mocked(db.user.create).mockResolvedValue({} as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: true,
        code: "123456",
        expires: new Date(),
      });
      // Resend 3.5 no lanza: devuelve { error }, que sendEmail traduce a { ok: false }.
      vi.mocked(sendVerificationCodeEmail).mockResolvedValue({
        ok: false,
        error: "Resend caído",
      });

      const result = await register({
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
      });

      expect(result.error).toBeUndefined();
      expect(result).toEqual({
        verificationRequired: true,
        message:
          "Cuenta creada. Hubo un error al enviar el correo. Por favor inténtalo de nuevo.",
      });
    });

    it("debería crear la cuenta y devolver verificationRequired en el camino feliz", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);
      vi.mocked(resolveUserIdentity).mockResolvedValue({
        universityId: "uni1",
        username: "juan.perez",
      });
      vi.mocked(db.user.create).mockResolvedValue({} as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: true,
        code: "123456",
        expires: new Date(),
      });

      const result = await register({
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
      });

      expect(result).toEqual({
        verificationRequired: true,
        message: "Registro realizado con éxito. Te enviamos un código de 6 dígitos.",
      });
      expect(sendVerificationCodeEmail).toHaveBeenCalledWith(YACHAY_EMAIL, "123456", "Juan");
    });

    it("NO debería decir que envió un código cuando se agotó el cupo", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);
      vi.mocked(resolveUserIdentity).mockResolvedValue({
        universityId: "uni1",
        username: "juan.perez",
      });
      vi.mocked(db.user.create).mockResolvedValue({} as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: false,
        reason: "send_limit",
      });

      const result = await register({
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
      });

      expect(result).toEqual({
        verificationRequired: true,
        message: "Cuenta creada. Has solicitado demasiados códigos. Inténtalo más tarde.",
      });
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
    });

    it('debería devolver "Email ya registrado" cuando el correo ya existe, sin llamar a create', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue({ id: "existing" } as any);

      const result = await register({
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
      });

      expect(result).toEqual({ error: "Email ya registrado" });
      expect(db.user.create).not.toHaveBeenCalled();
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
    });
  });

  describe("resendVerificationCode", () => {
    it("debería refrescar la cookie al reenviar, no solo el código", async () => {
      // Regresión: la cookie tiene un maxAge de 15 min que corre desde
      // login()/register(). Si el reenvío no la vuelve a fijar, quien reenvía
      // en el minuto 14 recibe un código válido 15 min más pero pierde la
      // cookie en el minuto 15, y al ingresarlo obtiene "sesión expirada".
      vi.mocked(getPendingVerificationEmail).mockResolvedValue(YACHAY_EMAIL);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        emailVerified: null,
      } as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: true,
        code: "654321",
        expires: new Date(),
      });

      const result = await resendVerificationCode();

      expect(result).toEqual({ success: "Te enviamos un nuevo código." });
      expect(setPendingVerificationEmail).toHaveBeenCalledWith(YACHAY_EMAIL);
      expect(sendVerificationCodeEmail).toHaveBeenCalledWith(YACHAY_EMAIL, "654321", "Juan");
    });

    it("NO debería reenviar ni refrescar la cookie cuando la cuenta ya está verificada", async () => {
      vi.mocked(getPendingVerificationEmail).mockResolvedValue(YACHAY_EMAIL);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        emailVerified: new Date(),
      } as any);

      const result = await resendVerificationCode();

      expect(result).toEqual({ error: "Vuelve a iniciar sesión." });
      expect(issueVerificationCode).not.toHaveBeenCalled();
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
      expect(setPendingVerificationEmail).not.toHaveBeenCalled();
    });

    it("debería devolver un error cuando el correo no se pudo enviar", async () => {
      vi.mocked(getPendingVerificationEmail).mockResolvedValue(YACHAY_EMAIL);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        emailVerified: null,
      } as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: true,
        code: "654321",
        expires: new Date(),
      });
      vi.mocked(sendVerificationCodeEmail).mockResolvedValue({
        ok: false,
        error: "Resend caído",
      });

      const result = await resendVerificationCode();

      expect(result).toEqual({
        error: "Hubo un error al enviar el correo. Por favor inténtalo de nuevo.",
      });
    });

    it("debería informar el cooldown sin enviar correo cuando aún no pasa el tiempo mínimo", async () => {
      vi.mocked(getPendingVerificationEmail).mockResolvedValue(YACHAY_EMAIL);
      vi.mocked(db.user.findUnique).mockResolvedValue({
        id: "u1",
        email: YACHAY_EMAIL,
        firstname: "Juan",
        emailVerified: null,
      } as any);
      vi.mocked(issueVerificationCode).mockResolvedValue({
        ok: false,
        reason: "cooldown",
        retryAfterSeconds: 42,
      });

      const result = await resendVerificationCode();

      expect(result).toEqual({
        error: "Espera 42 segundos antes de solicitar otro código.",
      });
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
    });
  });
});
