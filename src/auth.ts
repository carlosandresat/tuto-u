import NextAuth from "next-auth"
import authConfig from "@/auth.config"
import { PrismaAdapter } from "@auth/prisma-adapter"

import {db} from "@/lib/db"

// El callback `jwt` (que invalida la sesión tras un cambio de contraseña)
// vive en auth.config.ts para que el proxy lo comparta. Aquí solo se añade el
// callback `session`; `callbacks` va DESPUÉS de `...authConfig` para no pisar
// el `jwt` de la config compartida.
export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(db),
  callbacks: {
    ...authConfig.callbacks,
    session({ token, session }) {
      if (token.sub && session.user) {
        session.user.id = token.sub;
      }
      return session
    },
  },
})
