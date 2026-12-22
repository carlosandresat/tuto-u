import { describe, it, expect } from "vitest";
import { DEFAULT_LOGIN_REDIRECT, publicRoutes, safeCallbackUrl } from "@/routes";

describe("routes - safeCallbackUrl", () => {
  it("debería aceptar una ruta relativa simple", () => {
    expect(safeCallbackUrl("/home")).toBe("/home");
  });

  it("debería conservar el query string", () => {
    expect(safeCallbackUrl("/x/profile?a=1")).toBe("/x/profile?a=1");
  });

  it.each([
    ["//evil.com"],
    ["/\\evil.com"],
    ["https://evil.com"],
    ["javascript:alert(1)"],
    ["home"],
    [""],
  ])("debería rechazar %s (no es una ruta relativa segura)", (value) => {
    expect(safeCallbackUrl(value)).toBe(DEFAULT_LOGIN_REDIRECT);
  });

  it("debería rechazar caracteres de control que el navegador descartaría", () => {
    expect(safeCallbackUrl("/\t/evil.com")).toBe(DEFAULT_LOGIN_REDIRECT);
    expect(safeCallbackUrl("/\n/evil.com")).toBe(DEFAULT_LOGIN_REDIRECT);
  });

  it.each([["/auth/login"], ["/auth"], ["/AUTH/login"], ["/home/../auth/login"], ["/api/auth/signout"]])(
    "debería rechazar %s para no volver al flujo de autenticación",
    (value) => {
      expect(safeCallbackUrl(value)).toBe(DEFAULT_LOGIN_REDIRECT);
    }
  );

  it("debería aceptar rutas que solo empiezan parecido a /auth", () => {
    expect(safeCallbackUrl("/authors")).toBe("/authors");
  });

  it.each([[undefined], [null], [42], [["/home"]]])(
    "debería devolver el destino por defecto para %s",
    (value) => {
      expect(safeCallbackUrl(value)).toBe(DEFAULT_LOGIN_REDIRECT);
    }
  );
});

describe("routes - publicRoutes", () => {
  it.each([["/terms"], ["/privacy"]])(
    "debería dejar %s abierta sin sesión, para leerla antes de registrarse",
    (path) => {
      expect(publicRoutes).toContain(path);
    }
  );
});
