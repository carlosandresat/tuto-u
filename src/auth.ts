import NextAuth from "next-auth"
import type { JWT } from "next-auth/jwt"
import authConfig from "@/auth.config"
import { PrismaAdapter } from "@auth/prisma-adapter"

import {db} from "@/lib/db"

/**
 * Decide si un token sigue valiendo después de un cambio de contraseña.
 * Exportada para las pruebas.
 *
 * NO se compara contra `token.iat`: @auth/core vuelve a firmar el token en
 * cada lectura de la sesión (`jwt.encode` llama a `setIssuedAt()`), y
 * proxy.ts lo hace en CADA petición y devuelve la cookie nueva. Así `iat`
 * siempre es "hace un momento" y la comparación solo funcionaría en la
 * primera petición después del cambio. En su lugar, al iniciar sesión se
 * guarda `authTimeMs`, un claim propio que sobrevive a cada nueva firma: la
 * instancia del proxy no tiene callback `jwt` propio y devuelve el token tal
 * cual.
 *
 * Un token sin `authTimeMs` (emitido antes de este cambio) cuenta como
 * iniciado en el instante 0: sigue valiendo hasta que esa cuenta cambie su
 * contraseña.
 */
export const validateTokenAgainstPasswordChange = async (
  token: JWT
): Promise<JWT | null> => {
  if (!token.sub) return token

  let user: { passwordChangedAt: Date | null } | null
  try {
    user = await db.user.findUnique({
      where: { id: token.sub },
      select: { passwordChangedAt: true },
    })
  } catch (error) {
    // Ante una falla de la base se mantiene la sesión: cerrar la de todos los
    // usuarios por un corte momentáneo sería peor, y con la base caída la app
    // tampoco puede leer nada.
    console.error("[auth] No se pudo revisar passwordChangedAt", error)
    return token
  }

  // La cuenta ya no existe: la sesión tampoco.
  if (!user) return null

  const authTimeMs = typeof token.authTimeMs === "number" ? token.authTimeMs : 0
  if (user.passwordChangedAt && user.passwordChangedAt.getTime() > authTimeMs) {
    return null
  }
  return token
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  callbacks: {
    session({ token, session }) {
      if (token.sub && session.user) {
        session.user.id = token.sub;
      }
      return session
    },
    async jwt({ token, user }) {
      // `user` solo llega al iniciar sesión: la contraseña se acaba de
      // comprobar, así que se marca el momento y no hace falta ir a la base.
      if (user) {
        token.authTimeMs = Date.now()
        return token
      }
      // Devolver null hace que @auth/core trate la sesión como inexistente
      // (auth() devuelve null) y borre la cookie cuando puede escribirla.
      return validateTokenAgainstPasswordChange(token)
    }
  },
  adapter: PrismaAdapter(db),
  ...authConfig
})
