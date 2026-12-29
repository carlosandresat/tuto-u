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

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-real-ip": "203.0.113.7" })),
}));

vi.mock("@/lib/login-throttle", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login-throttle")>()),
  reserveLoginAttempt: vi.fn(),
  releaseLoginAttempt: vi.fn(),
}));

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { AuthError } from "next-auth";
import {
  LOGIN_BLOCKED_CODE,
  LOGIN_BLOCKED_MESSAGE,
  releaseLoginAttempt,
  reserveLoginAttempt,
} from "@/lib/login-throttle";
import { db } from "@/lib/db";
import { ACCOUNT_SUSPENDED_CODE } from "@/lib/account-status";
import { TERMS_VERSION } from "@/lib/legal";
import { signIn } from "@/auth";
import { resolveUserIdentity } from "@/lib/user-identity";
import { issueVerificationCode, verifyVerificationCode } from "@/lib/verification-code";
import { Prisma } from "@/generated/prisma/client";
import { DUMMY_PASSWORD_HASH } from "@/auth.config";
import { sendVerificationCodeEmail } from "@/lib/mail";
import {
  getPendingVerificationEmail,
  setPendingVerificationEmail,
} from "@/lib/verification-cookie";
import { login, register } from "@/actions/login";
import { resendVerificationCode, verifyEmailCode } from "@/actions/verification";

// Un P2002 con la forma que produce el driver adapter de Prisma 7 (adapter-pg):
// las columnas vienen en meta.driverAdapterError.cause.constraint.fields.
const uniqueViolation = (fields: string[]) =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.8.0",
    meta: {
      modelName: "User",
      driverAdapterError: {
        cause: { kind: "UniqueConstraintViolation", constraint: { fields } },
      },
    },
  });

const YACHAY_EMAIL = "juan.perez@yachaytech.edu.ec";

describe("actions/login - verificación de correo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.EMAIL_VERIFICATION_ENFORCED = "true";
    vi.mocked(sendVerificationCodeEmail).mockResolvedValue({ ok: true });
    vi.mocked(headers).mockResolvedValue(new Headers({ "x-real-ip": "203.0.113.7" }) as any);
    vi.mocked(reserveLoginAttempt).mockResolvedValue(true);
  });

  describe("login - límite de intentos", () => {
    const credentials = { email: YACHAY_EMAIL, password: "password123" };

    it("NO debería consultar la cuenta ni llamar a signIn cuando hay bloqueo", async () => {
      vi.mocked(reserveLoginAttempt).mockResolvedValue(false);
      expect(await login(credentials)).toEqual({ error: LOGIN_BLOCKED_MESSAGE });
      expect(reserveLoginAttempt).toHaveBeenCalledWith("form", YACHAY_EMAIL, "203.0.113.7");
      expect(db.user.findUnique).not.toHaveBeenCalled();
      expect(signIn).not.toHaveBeenCalled();
    });

    it("debería mostrar el mismo aviso cuando el bloqueo viene de authorize", async () => {
      const error = Object.assign(new AuthError("CredentialsSignin"), { code: LOGIN_BLOCKED_CODE });
      error.type = "CredentialsSignin" as any;
      vi.mocked(signIn).mockRejectedValue(error);
      expect(await login(credentials)).toEqual({ error: LOGIN_BLOCKED_MESSAGE });
    });

    it("NO debería liberar el intento cuando la contraseña es incorrecta", async () => {
      const error = new AuthError("CredentialsSignin");
      error.type = "CredentialsSignin" as any;
      vi.mocked(signIn).mockRejectedValue(error);
      expect(await login(credentials)).toEqual({ error: "¡Credenciales inválidas!" });
      expect(releaseLoginAttempt).not.toHaveBeenCalled();
    });

    it("debería liberar el intento cuando signIn redirige", async () => {
      const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/home;303;" });
      vi.mocked(signIn).mockRejectedValue(redirect);
      await expect(login(credentials)).rejects.toBe(redirect);
      expect(releaseLoginAttempt).toHaveBeenCalledWith("form", YACHAY_EMAIL, "203.0.113.7");
    });
  });

  describe("login - cuenta suspendida", () => {
    const suspended = {
      suspendedAt: new Date("2026-12-01T00:00:00Z"),
      // 18:00 en Ecuador.
      suspendedUntil: new Date("2999-01-05T23:00:00Z") as Date | null,
      suspensionReason: "Acoso a otra persona",
    };
    const signInFailsWith = (code?: string) => {
      const error = Object.assign(new AuthError("CredentialsSignin"), { code });
      error.type = "CredentialsSignin" as any;
      vi.mocked(signIn).mockRejectedValue(error);
    };

    it.each(["true", "false"])(
      "debería mostrar motivo y fecha con la contraseña correcta (verificación: %s)",
      async (enforced) => {
        process.env.EMAIL_VERIFICATION_ENFORCED = enforced;
        vi.mocked(db.user.findUnique).mockResolvedValue({
          ...suspended,
          password: "hash",
          emailVerified: new Date(),
        } as any);
        signInFailsWith(ACCOUNT_SUSPENDED_CODE);

        expect(await login({ email: YACHAY_EMAIL, password: "password123" })).toEqual({
          suspension: {
            reason: "Acoso a otra persona",
            until: expect.stringMatching(/05 de enero de 2999.*18:00.*Hora de Ecuador/),
          },
        });
        expect(releaseLoginAttempt).toHaveBeenCalledWith("form", YACHAY_EMAIL, "203.0.113.7");
      }
    );

    it("NO debería revelar nada con una contraseña incorrecta", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue({
        ...suspended,
        password: await bcrypt.hash("la-correcta", 4),
        emailVerified: null,
      } as any);
      signInFailsWith("credentials");

      expect(await login({ email: YACHAY_EMAIL, password: "incorrecta" })).toEqual({
        error: "¡Credenciales inválidas!",
      });
    });

    it("NO debería enviar un código de verificación a una cuenta suspendida", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue({
        ...suspended,
        suspendedUntil: null,
        password: await bcrypt.hash("password123", 4),
        emailVerified: null,
      } as any);

      expect(await login({ email: YACHAY_EMAIL, password: "password123" })).toEqual({
        suspension: { reason: "Acoso a otra persona", until: null },
      });
      expect(issueVerificationCode).not.toHaveBeenCalled();
      expect(setPendingVerificationEmail).not.toHaveBeenCalled();
      expect(signIn).not.toHaveBeenCalled();
    });

    it("debería pedir reintentar si la suspensión venció justo entonces", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue({
        ...suspended,
        suspendedUntil: new Date(Date.now() - 1),
        password: "hash",
        emailVerified: new Date(),
      } as any);
      signInFailsWith(ACCOUNT_SUSPENDED_CODE);

      expect(await login({ email: YACHAY_EMAIL, password: "password123" })).toEqual({
        error: "No se pudo iniciar sesión. Inténtalo de nuevo.",
      });
    });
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

    it("debería pasar el callbackUrl a signIn como redirectTo", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);

      await login({ email: YACHAY_EMAIL, password: "password123" }, "/x/profile?a=1");

      expect(signIn).toHaveBeenCalledWith(
        "credentials",
        expect.objectContaining({ redirectTo: "/x/profile?a=1" })
      );
    });

    it("debería usar /home en redirectTo cuando el callbackUrl es externo o falta", async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);

      await login({ email: YACHAY_EMAIL, password: "password123" }, "https://evil.com");
      await login({ email: YACHAY_EMAIL, password: "password123" });

      expect(signIn).toHaveBeenNthCalledWith(
        1,
        "credentials",
        expect.objectContaining({ redirectTo: "/home" })
      );
      expect(signIn).toHaveBeenNthCalledWith(
        2,
        "credentials",
        expect.objectContaining({ redirectTo: "/home" })
      );
    });

    it("debería omitir el chequeo de verificación cuando EMAIL_VERIFICATION_ENFORCED es false", async () => {
      process.env.EMAIL_VERIFICATION_ENFORCED = "false";

      await login({ email: YACHAY_EMAIL, password: "password123" });

      expect(db.user.findUnique).not.toHaveBeenCalled();
      expect(signIn).toHaveBeenCalledTimes(1);
    });

    it("debería comparar contra un hash de relleno cuando la cuenta no existe", async () => {
      // Sin este compare, un correo inexistente respondía más rápido que una
      // contraseña incorrecta, y el tiempo revelaba qué correos existen.
      const compareSpy = vi.spyOn(bcrypt, "compare");
      vi.mocked(db.user.findUnique).mockResolvedValue(null);

      await login({ email: "nadie@yachaytech.edu.ec", password: "cualquiera" });

      expect(compareSpy).toHaveBeenCalledWith("cualquiera", DUMMY_PASSWORD_HASH);
      compareSpy.mockRestore();
    });

    it("debería devolver un error, sin lanzar, cuando falla la base de datos", async () => {
      vi.mocked(db.user.findUnique).mockRejectedValue(new Error("db caída"));

      const result = await login({ email: YACHAY_EMAIL, password: "password123" });

      expect(result).toEqual({ error: "No se pudo iniciar sesión. Inténtalo de nuevo." });
      expect(signIn).not.toHaveBeenCalled();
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
        acceptTerms: true,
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
        acceptTerms: true,
      });

      expect(result).toEqual({
        verificationRequired: true,
        message: "Registro realizado con éxito. Te enviamos un código de 6 dígitos.",
      });
      expect(vi.mocked(db.user.create).mock.calls[0][0].data).toMatchObject({
        termsAcceptedAt: expect.any(Date),
        termsVersion: TERMS_VERSION,
      });
      expect(sendVerificationCodeEmail).toHaveBeenCalledWith(YACHAY_EMAIL, "123456", "Juan");
    });

    it('debería devolver "Email ya registrado" cuando create choca en email', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);
      vi.mocked(resolveUserIdentity).mockResolvedValue({
        universityId: "uni1",
        username: "juan.perez",
      });
      vi.mocked(db.user.create).mockRejectedValue(uniqueViolation(["email"]));

      const result = await register({
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
        acceptTerms: true,
      });

      expect(result).toEqual({ error: "Email ya registrado" });
    });

    it('NO debería decir "Email ya registrado" cuando create choca en el username', async () => {
      vi.mocked(db.user.findUnique).mockResolvedValue(null);
      vi.mocked(resolveUserIdentity).mockResolvedValue({
        universityId: "uni1",
        username: "juan.perez",
      });
      vi.mocked(db.user.create).mockRejectedValue(
        uniqueViolation(["university_id", "username"])
      );

      const result = await register({
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
        acceptTerms: true,
      });

      expect(result).toEqual({
        error: "No se pudo completar el registro. Inténtalo de nuevo.",
      });
      expect(setPendingVerificationEmail).not.toHaveBeenCalled();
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
        acceptTerms: true,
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
        acceptTerms: true,
      });

      expect(result).toEqual({ error: "Email ya registrado" });
      expect(db.user.create).not.toHaveBeenCalled();
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
    });

    it("NO debería crear la cuenta si no se aceptaron los términos, aunque se salte el formulario", async () => {
      const data = {
        firstname: "Juan",
        lastname: "Perez",
        email: YACHAY_EMAIL,
        password: "password123",
      };

      expect(await register({ ...data, acceptTerms: false })).toEqual({ error: "Campos inválidos" });
      expect(await register(data as any)).toEqual({ error: "Campos inválidos" });
      expect(db.user.create).not.toHaveBeenCalled();
    });
  });

  describe("verifyEmailCode", () => {
    it("debería devolver un error, sin lanzar, cuando falla la base de datos", async () => {
      vi.mocked(getPendingVerificationEmail).mockResolvedValue(YACHAY_EMAIL);
      vi.mocked(verifyVerificationCode).mockRejectedValue(new Error("db caída"));

      const result = await verifyEmailCode({ code: "123456" });

      expect(result).toEqual({
        error: "No se pudo verificar el código. Inténtalo de nuevo.",
      });
    });
  });

  describe("resendVerificationCode", () => {
    it("debería devolver un error, sin lanzar, cuando falla la base de datos", async () => {
      vi.mocked(getPendingVerificationEmail).mockResolvedValue(YACHAY_EMAIL);
      vi.mocked(db.user.findUnique).mockRejectedValue(new Error("db caída"));

      const result = await resendVerificationCode();

      expect(result).toEqual({
        error: "Hubo un error al enviar el correo. Por favor inténtalo de nuevo.",
      });
      expect(sendVerificationCodeEmail).not.toHaveBeenCalled();
    });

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
