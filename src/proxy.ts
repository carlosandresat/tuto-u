import authConfig from "@/auth.config"
import NextAuth from "next-auth"
import {
    ACCEPT_TERMS_ROUTE,
    ACCOUNT_EXPORT_ROUTE,
    ACCOUNT_ROUTE,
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

    // Cuentas que no han aceptado la versión vigente de los Términos: la aceptan
    // antes de seguir. Las páginas públicas quedan abiertas (hay que poder
    // leer /terms y /privacy), igual que las de descargar los datos y eliminar
    // la cuenta. Solo con `false` explícito: si la base falló,
    // el dato no se conoce y no se bloquea a nadie.
    //
    // Los POST (server actions) pasan: tras el login la URL sigue siendo la
    // página pedida aunque se muestre ACCEPT_TERMS_ROUTE, así que el propio
    // botón de aceptar hace POST a esa página y redirigirlo lo rompería.
    if (
        req.method !== "POST" &&
        req.auth?.termsAccepted === false &&
        !isPublicRoute &&
        ![ACCEPT_TERMS_ROUTE, ACCOUNT_ROUTE, ACCOUNT_EXPORT_ROUTE].includes(nextUrl.pathname)
    ){
        const acceptUrl = new URL(ACCEPT_TERMS_ROUTE, nextUrl);
        acceptUrl.searchParams.set(CALLBACK_URL_PARAM, `${nextUrl.pathname}${nextUrl.search}`);
        return Response.redirect(acceptUrl)
    }

    return
})

export const config = {
    matcher: ['/((?!.*\\..*|_next).*)', '/', '/(api)(.*)'],
};
