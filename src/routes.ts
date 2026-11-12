export const publicRoutes = [
    "/",
    "/faq",
    "/ourteam",
    "/preregister",
    "/patch-notes",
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
