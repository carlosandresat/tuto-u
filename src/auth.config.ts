import type { NextAuthConfig } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { LoginSchema } from "@/schemas"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"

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

export default { 
    session: { strategy: "jwt", maxAge: SESSION_MAX_AGE_SECONDS },
    providers: [
        Credentials({
            async authorize(credentials) {
                const validatedFields = LoginSchema.safeParse(credentials);

                if (validatedFields.success) {
                    const { email, password } = validatedFields.data;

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