import { CredentialsSignin, type NextAuthConfig } from "next-auth"
import type { JWT } from "next-auth/jwt"
import Credentials from "next-auth/providers/credentials"
import { LoginSchema } from "@/schemas"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { ACCOUNT_SUSPENDED_CODE, isSuspended, type SuspensionFields } from "@/lib/account-status"
import { TERMS_VERSION } from "@/lib/legal"
import {
    LOGIN_BLOCKED_CODE,
    getClientIp,
    releaseLoginAttempt,
    reserveLoginAttempt,
} from "@/lib/login-throttle"

declare module "next-auth" {
    interface Session {
        /** Solo lo lleva `req.auth` en proxy.ts (ver el callback `session`). */
        termsAccepted?: boolean
    }
}

/**
 * Hash bcrypt (costo 10, igual que el registro) de un secreto aleatorio que
 * nadie conoce. Se compara contra él cuando la cuenta no existe o no tiene
 * contraseña, para que esa respuesta tarde lo mismo que una contraseña
 * incorrecta y el tiempo no revele qué correos están registrados.
 */
export const DUMMY_PASSWORD_HASH =
    "$2a$10$HkHcJQrF4tOJuGBBKx11Eu6dvBdI4/E/Un.sXZRYdw5WSvC0FWbT2"

/**
 * Una sesión vence tras 7 días sin uso; cada petición la renueva. Va aquí, y
 * no solo en src/auth.ts, porque proxy.ts crea su propia instancia con esta
 * config y vuelve a firmar la cookie en cada petición: con el valor por
 * defecto (30 días) esa nueva firma alargaba el plazo.
 */
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

/**
 * Decide si un token sigue valiendo: deja de valer si la contraseña cambió después
 * de iniciar sesión, o si la cuenta fue eliminada o está suspendida.
 *
 * Vive aquí, y no en src/auth.ts, para que también la use la instancia de
 * proxy.ts: si solo la tuviera auth.ts, el proxy daría por buena una sesión
 * invalidada, dejaría pasar la petición y la página fallaría con un 500 al
 * leer datos sin sesión. Con el callback aquí, el proxy ve `req.auth` nulo,
 * manda al login y borra la cookie.
 *
 * NO se compara contra `token.iat`: @auth/core vuelve a firmar el token en
 * cada lectura de la sesión (`jwt.encode` llama a `setIssuedAt()`), y
 * proxy.ts lo hace en CADA petición. Así `iat` siempre es "hace un momento".
 * En su lugar, al iniciar sesión se guarda `authTimeMs`, un claim propio que
 * sobrevive a cada nueva firma.
 *
 * Un token sin `authTimeMs` (emitido antes de este cambio) cuenta como
 * iniciado en el instante 0: sigue valiendo hasta que esa cuenta cambie su
 * contraseña.
 *
 * De paso anota en `termsAccepted` si la cuenta aceptó la versión vigente de los Términos: proxy.ts
 * lo necesita en cada petición y así no hace falta otra consulta.
 */
export const validateTokenAgainstPasswordChange = async (
    token: JWT
): Promise<JWT | null> => {
    if (!token.sub) return token

    let user:
        | ({ passwordChangedAt: Date | null; termsVersion: string | null; deletedAt: Date | null } & SuspensionFields)
        | null
    try {
        user = await db.user.findUnique({
            where: { id: token.sub },
            select: {
                passwordChangedAt: true,
                termsVersion: true,
                deletedAt: true,
                suspendedAt: true,
                suspendedUntil: true,
            },
        })
    } catch (error) {
        // Ante una falla de la base se mantiene la sesión: cerrar la de todos
        // los usuarios por un corte momentáneo sería peor, y con la base caída
        // la app tampoco puede leer nada.
        console.error("[auth] No se pudo revisar passwordChangedAt", error)
        return token
    }

    // La cuenta ya no existe, fue eliminada o está suspendida: la sesión tampoco vale.
    if (!user || user.deletedAt || isSuspended(user)) return null

    const authTimeMs = typeof token.authTimeMs === "number" ? token.authTimeMs : 0
    if (user.passwordChangedAt && user.passwordChangedAt.getTime() > authTimeMs) {
        return null
    }
    token.termsAccepted = user.termsVersion === TERMS_VERSION
    return token
}

export default { 
    session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
    callbacks: {
        async jwt({ token, user }) {
            // `user` solo llega al iniciar sesión: la contraseña se acaba de
            // comprobar, así que se marca el momento y no hace falta ir a la base.
            if (user) {
                token.authTimeMs = Date.now()
                return token
            }
            // Devolver null hace que @auth/core trate la sesión como
            // inexistente (auth() y req.auth son null) y borre la cookie.
            return validateTokenAgainstPasswordChange(token)
        },
        // Para proxy.ts, que usa esta config tal cual. src/auth.ts define su
        // propio `session`, así que auth() no expone este dato.
        session({ session, token }) {
            if (typeof token.termsAccepted === "boolean") {
                session.termsAccepted = token.termsAccepted
            }
            return session
        },
    },
    providers: [
        Credentials({
            async authorize(credentials, request) {
                const validatedFields = LoginSchema.safeParse(credentials);

                if (validatedFields.success) {
                    const { email, password } = validatedFields.data;

                    // login() ya contó su propio intento. Este cubre los POST
                    // directos a /api/auth/callback/credentials.
                    const ip = getClientIp(request.headers);
                    if (!(await reserveLoginAttempt("api", email, ip))) {
                        const blocked = new CredentialsSignin();
                        blocked.code = LOGIN_BLOCKED_CODE;
                        throw blocked;
                    }

                    const user = await db.user.findUnique({
                        where: {
                            email,
                        },
                    });

                    if (!user || !user.password) {
                        await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
                        return null;
                    }

                    const passwordsMatch = await bcrypt.compare(
                        password,
                        user.password
                    )

                    if (passwordsMatch) {
                        await releaseLoginAttempt("api", email, ip);
                        // Solo aquí, con la contraseña ya comprobada: antes, la
                        // respuesta revelaría la suspensión a cualquiera. login()
                        // reconoce el código y lee el motivo de la base.
                        if (isSuspended(user)) {
                            const suspended = new CredentialsSignin();
                            suspended.code = ACCOUNT_SUSPENDED_CODE;
                            throw suspended;
                        }
                        // Respaldo de seguridad: cierra un POST directo a
                        // /api/auth/callback/credentials que evite la acción
                        // login() por completo. No puede llevar un mensaje útil
                        // -- devolver null aquí colapsa siempre a
                        // "CredentialsSignin", así que el mensaje amable para un
                        // usuario sin verificar vive en login() (src/actions/login.ts),
                        // que corre el mismo chequeo ANTES de llegar aquí.
                        const enforcementDisabled =
                            process.env.EMAIL_VERIFICATION_ENFORCED === "false";
                        if (!enforcementDisabled && !user.emailVerified) {
                            return null;
                        }
                        return user;
                    }

                }
                return null;
            },
        })
    ] 
} satisfies NextAuthConfig