export const publicRoutes = [
    "/",
    "/faq",
    "/ourteam",
    "/preregister",
    "/patch-notes",
    // Términos y Privacidad deben poder leerse antes de crear una cuenta.
    "/terms",
    "/privacy",
    // Confirmación tras eliminar la cuenta: ya no hay sesión.
    "/account-deleted",
    // El enlace de restablecimiento debe abrirse aunque haya sesión iniciada.
    "/auth/new-password",
];

export const authRoutes = [
    "/auth/login",
    "/auth/register",
    "/auth/reset",
    "/auth/verify-email",
];

export const apiAuthPrefix = "/api/auth";

export const DEFAULT_LOGIN_REDIRECT = "/home"

/**
 * Pantalla donde una cuenta acepta la versión vigente de los Términos. Exige sesión, así que no va en publicRoutes.
 */
export const ACCEPT_TERMS_ROUTE = "/accept-terms"

/**
 * Descargar los datos y eliminar la cuenta. Exige sesión, pero no haber aceptado
 * los Términos: quien no está de acuerdo también debe poder irse.
 */
export const ACCOUNT_ROUTE = "/account"
export const ACCOUNT_EXPORT_ROUTE = "/account/export"


/** Nombre del query param con la página a la que volver tras el login. */
export const CALLBACK_URL_PARAM = "callbackUrl";

// Caracteres de control C0, DEL y C1. Los navegadores descartan tabs y saltos
// de línea al parsear una URL, así que "/\t/evil.com" terminaría siendo
// "//evil.com": se rechazan antes de mirar nada más.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/**
 * Devuelve `value` solo si es una ruta relativa de este mismo sitio a la que
 * es seguro redirigir después del login; en cualquier otro caso,
 * DEFAULT_LOGIN_REDIRECT. Pura y sin dependencias: la usan proxy.ts (edge) y
 * login() (servidor).
 *
 * Se rechaza:
 * - lo que no es string o no empieza con "/" (URLs absolutas, "javascript:"...);
 * - "//host" y cualquier "\" ("/\host" lo normalizan los navegadores a
 *   "//host": un open redirect);
 * - caracteres de control;
 * - /auth/* y /api/auth/* (volver al login o a signout tras entrar es un bucle).
 */
export const safeCallbackUrl = (value: unknown): string => {
    if (typeof value !== "string") return DEFAULT_LOGIN_REDIRECT;
    if (!value.startsWith("/") || value.startsWith("//")) return DEFAULT_LOGIN_REDIRECT;
    if (value.includes("\\") || CONTROL_CHARS.test(value)) return DEFAULT_LOGIN_REDIRECT;

    let url: URL;
    try {
        url = new URL(value, "http://tuto-u.invalid");
    } catch {
        return DEFAULT_LOGIN_REDIRECT;
    }
    // Segunda red: si el parser resolviera a otro origen, no es relativa.
    if (url.origin !== "http://tuto-u.invalid") return DEFAULT_LOGIN_REDIRECT;

    const pathname = url.pathname.toLowerCase();
    const isAuthPath = (prefix: string) =>
        pathname === prefix || pathname.startsWith(`${prefix}/`);
    if (isAuthPath("/auth") || isAuthPath(apiAuthPrefix)) return DEFAULT_LOGIN_REDIRECT;

    // Se devuelve la forma ya normalizada (sin "..", etc.), la misma que se validó.
    return `${url.pathname}${url.search}${url.hash}`;
};
