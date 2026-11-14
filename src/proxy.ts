import authConfig from "@/auth.config"
import NextAuth from "next-auth"
import {
    CALLBACK_URL_PARAM,
    apiAuthPrefix,
    authRoutes,
    publicRoutes,
    safeCallbackUrl,
} from "@/routes"

const { auth } = NextAuth(authConfig)

export const proxy = auth((req) => {
    const { nextUrl } = req;
    const isLoggedIn = !!req.auth;

    const isApiAuthRoute = nextUrl.pathname.startsWith(apiAuthPrefix)
    const isUserProfile = /^\/[^\/]+\/profile$/.test(nextUrl.pathname);
    const isSyllabus = /^\/syllabus\/[^\/]+$/.test(nextUrl.pathname);
    const isPublicRoute = publicRoutes.includes(nextUrl.pathname) || isSyllabus || isUserProfile;
    const isAuthRoute = authRoutes.includes(nextUrl.pathname);

    if (isApiAuthRoute){
        return;
    }

    if(isAuthRoute){
        if(isLoggedIn){
            // Si ya hay sesión (p. ej. inició sesión en otra pestaña), respetar
            // el callbackUrl en vez de mandar siempre a DEFAULT_LOGIN_REDIRECT.
            const destination = safeCallbackUrl(nextUrl.searchParams.get(CALLBACK_URL_PARAM));
            return Response.redirect(new URL(destination, nextUrl))
        }
        return;
    }

    if (!isLoggedIn && !isPublicRoute){
        // Guardar la página pedida para volver a ella tras el login. login()
        // la valida otra vez con safeCallbackUrl: el query param lo controla
        // el cliente.
        const loginUrl = new URL("/auth/login", nextUrl);
        loginUrl.searchParams.set(CALLBACK_URL_PARAM, `${nextUrl.pathname}${nextUrl.search}`);
        return Response.redirect(loginUrl)
    }

    return
})

export const config = {
    matcher: ['/((?!.*\\..*|_next).*)', '/', '/(api)(.*)'],
};
