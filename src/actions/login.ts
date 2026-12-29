"use server";

import * as z from "zod";
import { LoginSchema, RegisterSchema } from "@/schemas";
import bcrypt from "bcryptjs";
import { signIn } from "@/auth";
import { safeCallbackUrl } from "@/routes";
import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import {
  ACCOUNT_SUSPENDED_CODE,
  isSuspended,
  type SuspensionFields,
} from "@/lib/account-status";
import { APP_TIME_ZONE_LABEL, formatAppDateTime } from "@/lib/app-time";
import { TERMS_VERSION } from "@/lib/legal";
import { resolveUserIdentity } from "@/lib/user-identity";
import {
  VERIFICATION_SEND_FAILED_MESSAGE,
  issueFailureMessage,
  issueVerificationCode,
} from "@/lib/verification-code";
import { sendVerificationCodeEmail } from "@/lib/mail";
import { setPendingVerificationEmail } from "@/lib/verification-cookie";
import { DUMMY_PASSWORD_HASH } from "@/auth.config";
import {
  LOGIN_BLOCKED_CODE,
  LOGIN_BLOCKED_MESSAGE,
  getClientIp,
  releaseLoginAttempt,
  reserveLoginAttempt,
} from "@/lib/login-throttle";

const verificationEnforced = () => process.env.EMAIL_VERIFICATION_ENFORCED !== "false";

/** redirect() lanza: signIn() termina así cuando el inicio de sesión funcionó. */
const isRedirect = (error: unknown): boolean =>
  String((error as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

const LOGIN_FAILED_ERROR = "No se pudo iniciar sesión. Inténtalo de nuevo.";

/** Si el inicio de sesión funciona no hay respuesta: signIn() redirige. */
type LoginResult = {
  error?: string;
  verificationRequired?: boolean;
  success?: string;
  /** `until` ya viene en hora de Ecuador; null si no tiene fecha final. */
  suspension?: { reason: string | null; until: string | null };
};

/** Lo que ve la persona suspendida. Úsalo solo tras comprobar la contraseña. */
const suspensionNotice = (
  user: SuspensionFields & { suspensionReason: string | null }
): LoginResult => ({
  suspension: {
    reason: user.suspensionReason,
    until: user.suspendedUntil
      ? `${formatAppDateTime(user.suspendedUntil)} - ${APP_TIME_ZONE_LABEL}`
      : null,
  },
});

/**
 * Columnas de un P2002. Con el driver adapter de Prisma 7 (adapter-pg) los
 * campos llegan en `meta.driverAdapterError.cause.constraint.fields`, con
 * nombres de columna; `meta.target` es el formato del motor clásico y se lee
 * por si acaso. Devuelve [] si no se pueden saber.
 */
const uniqueViolationFields = (error: Prisma.PrismaClientKnownRequestError): string[] => {
  const meta = error.meta as
    | {
        target?: unknown;
        driverAdapterError?: { cause?: { constraint?: { fields?: unknown } } };
      }
    | undefined;
  const fields = meta?.driverAdapterError?.cause?.constraint?.fields ?? meta?.target;
  return Array.isArray(fields) ? fields.map(String) : [];
};

/** El motivo no viaja en el error de Auth.js: se lee aparte. */
const readSuspension = async (email: string): Promise<LoginResult> => {
  try {
    const user = await db.user.findUnique({
      where: { email },
      select: { suspendedAt: true, suspendedUntil: true, suspensionReason: true },
    });
    // Puede haber vencido hace un instante: al reintentar, entra.
    if (user && isSuspended(user)) return suspensionNotice(user);
  } catch (error) {
    console.error("[login] No se pudo leer la suspensión", error);
  }
  return { error: LOGIN_FAILED_ERROR };
};

export const login = async (
  values: z.infer<typeof LoginSchema>,
  callbackUrl?: string
): Promise<LoginResult | undefined> => {
  const validatedFields = LoginSchema.safeParse(values);

  if (!validatedFields.success) {
    return { error: "¡Campos inválidos!" };
  }

  const { email, password } = validatedFields.data;

  // Antes de tocar la cuenta o la contraseña: el bloqueo responde igual exista
  // o no el correo.
  const ip = getClientIp(await headers());
  if (!(await reserveLoginAttempt("form", email, ip))) {
    return { error: LOGIN_BLOCKED_MESSAGE };
  }

  if (verificationEnforced()) {
    try {
      const existingUser = await db.user.findUnique({ where: { email } });

      // ORDEN CRÍTICO: la contraseña se verifica ANTES de revelar nada o de
      // enviar ningún correo. Sin esto este endpoint sería un oráculo de
      // enumeración de correos Y una bomba de correo (cualquiera podría hacer
      // POST con direcciones arbitrarias y forzarnos a mandarles un email).
      // Esto duplica el bcrypt.compare de authorize() (src/auth.config.ts) a
      // propósito: Auth.js v5 beta colapsa cualquier fallo de authorize() en
      // "CredentialsSignin" sin forma confiable de sacar "no verificado" de ahí.
      //
      // Siempre se corre exactamente UN compare aquí -- contra el hash real si
      // la cuenta existe sin verificar, contra DUMMY_PASSWORD_HASH en otro
      // caso -- y authorize() corre otro. Así una cuenta inexistente, una
      // verificada y una sin verificar con contraseña incorrecta tardan lo
      // mismo (dos compares), y el tiempo no dice cuál es cuál.
      const isUnverified = Boolean(existingUser?.password && !existingUser.emailVerified);
      const passwordsMatch = await bcrypt.compare(
        password,
        isUnverified ? existingUser!.password! : DUMMY_PASSWORD_HASH
      );

      if (isUnverified && passwordsMatch) {
        await releaseLoginAttempt("form", email, ip);
        if (isSuspended(existingUser!)) return suspensionNotice(existingUser!);
        await setPendingVerificationEmail(email);
        // Una contraseña incorrecta contra una cuenta sin verificar NO entra
        // a este bloque: cae directo a signIn() de abajo, authorize() devuelve
        // null, y el usuario ve "¡Credenciales inválidas!" -- idéntico a una
        // cuenta inexistente. No se envía ningún código en ese caso.
        //
        // En los tres casos se manda a la página de verificación (allí puede
        // reenviar), pero el mensaje solo dice "te enviamos un código" si el
        // código se emitió Y el correo salió.
        const issued = await issueVerificationCode(email);
        if (!issued.ok) {
          return {
            verificationRequired: true,
            success: `Debes verificar tu correo. ${issueFailureMessage(issued)}`,
          };
        }
        const sent = await sendVerificationCodeEmail(
          email,
          issued.code,
          existingUser!.firstname || "Estudiante"
        );
        if (!sent.ok) {
          return {
            verificationRequired: true,
            success: `Debes verificar tu correo. ${VERIFICATION_SEND_FAILED_MESSAGE}`,
          };
        }
        return {
          verificationRequired: true,
          success: "Debes verificar tu correo. Te enviamos un código de 6 dígitos.",
        };
      }
    } catch (error) {
      console.error("[login] Falló el chequeo de verificación", error);
      return { error: LOGIN_FAILED_ERROR };
    }
  }

  try {
    await signIn("credentials", {
      email,
      password,
      // callbackUrl viene del cliente (query param): safeCallbackUrl solo deja
      // pasar rutas relativas de este sitio fuera de /auth/*.
      redirectTo: safeCallbackUrl(callbackUrl),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case "CredentialsSignin": {
          const { code } = error as AuthError & { code?: string };
          if (code === LOGIN_BLOCKED_CODE) {
            return { error: LOGIN_BLOCKED_MESSAGE };
          }
          // authorize() solo lanza este código si la contraseña es correcta.
          if (code === ACCOUNT_SUSPENDED_CODE) {
            await releaseLoginAttempt("form", email, ip);
            return readSuspension(email);
          }
          return { error: "¡Credenciales inválidas!" };
        }
        default:
          return { error: "¡Algo está mal!" };
      }
    }
    if (isRedirect(error)) {
      await releaseLoginAttempt("form", email, ip);
    }
    throw error;
  }
};

export const register = async (data: z.infer<typeof RegisterSchema>) => {
  const validatedFields = RegisterSchema.safeParse(data);

  if (!validatedFields.success) {
    return { error: "Campos inválidos" };
  }

  const { firstname, lastname, password, email } = validatedFields.data;

  // Envuelve TODO el resto del flujo, no solo la escritura -- por convención
  // (ver AGENTS.md) las acciones nunca deben lanzar hacia el cliente. Pero,
  // a diferencia de la versión original, este catch exterior es un respaldo
  // genérico: el ÚNICO caso que se reporta como "Email ya registrado" es un
  // P2002 real en db.user.create, capturado en el catch interior de abajo. Un
  // fallo en resolveUserIdentity, en la consulta de duplicado, o en el envío
  // del correo ya no se disfraza de "correo duplicado".
  try {
    const existingUser = await db.user.findUnique({ where: { email } });

    if (existingUser) {
      return { error: "Email ya registrado" };
    }

    const identity = await resolveUserIdentity(email);

    if (!identity) {
      return { error: "Dominio de correo no permitido" };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    try {
      await db.user.create({
        data: {
          firstname,
          lastname,
          email,
          password: hashedPassword,
          username: identity.username,
          universityId: identity.universityId,
          // RegisterSchema ya exigió acceptTerms === true. La hora la pone el
          // servidor: es la constancia de la aceptación.
          termsAcceptedAt: new Date(),
          termsVersion: TERMS_VERSION,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        // Solo un choque en `email` es "ya registrado" (carrera real con otro
        // registro del mismo correo). Un choque en [university_id, username]
        // es una carrera entre dos registros que generaron el mismo username:
        // reintentar genera otro, así que se pide reintentar.
        if (uniqueViolationFields(error).includes("email")) {
          return { error: "Email ya registrado" };
        }
        console.error("[register] P2002 fuera de email", error.meta);
        return { error: "No se pudo completar el registro. Inténtalo de nuevo." };
      }
      throw error; // cualquier otra falla la maneja el catch exterior
    }

    if (!verificationEnforced()) {
      return { message: "Registro realizado con éxito" };
    }

    await setPendingVerificationEmail(email);

    // La cuenta ya existe: aunque el código no salga, se manda a verificar
    // (allí puede reenviar), pero sin afirmar que se envió.
    const issued = await issueVerificationCode(email);
    if (!issued.ok) {
      return {
        verificationRequired: true,
        message: `Cuenta creada. ${issueFailureMessage(issued)}`,
      };
    }
    const sent = await sendVerificationCodeEmail(email, issued.code, firstname);
    if (!sent.ok) {
      return {
        verificationRequired: true,
        message: `Cuenta creada. ${VERIFICATION_SEND_FAILED_MESSAGE}`,
      };
    }

    return {
      verificationRequired: true,
      message: "Registro realizado con éxito. Te enviamos un código de 6 dígitos.",
    };
  } catch (error) {
    console.error("[register] Falló el registro", error);
    return { error: "No se pudo completar el registro. Inténtalo de nuevo." };
  }
};
