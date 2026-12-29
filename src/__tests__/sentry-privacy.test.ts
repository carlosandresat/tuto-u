import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { cleanEvent, cleanMessage, SENTRY_OPTIONS } from "@/lib/sentry-privacy";

const EMAIL = "ficticio.estudiante@yachaytech.edu.ec";

function event(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
  return {
    type: undefined,
    event_id: "a".repeat(32),
    platform: "node",
    exception: { values: [{ type: "TypeError", value: "x is not a function" }] },
    ...overrides,
  };
}

describe("cleanEvent", () => {
  it("debería quitar todo lo que identifica a la persona o a su petición", () => {
    const dirty = event({
      user: { id: "user-1", email: EMAIL, ip_address: "190.15.1.2" },
      request: {
        url: "https://tutou.app/auth/reset?token=secreto",
        query_string: "token=secreto",
        cookies: { session: "secreto" },
        headers: { cookie: "secreto", "x-forwarded-for": "190.15.1.2" },
        data: { password: "secreto" },
      },
      server_name: "maquina-de-ana",
      message: `falló ${EMAIL}`,
      breadcrumbs: [{ message: `clic en ${EMAIL}` }],
      extra: { arguments: ["secreto"] },
      contexts: { nextjs: { request_path: "/ana/profile?x=secreto" } },
      tags: { correo: EMAIL },
      sdkProcessingMetadata: { normalizedRequest: { cookies: { session: "secreto" } } },
      exception: {
        values: [
          {
            type: "TypeError",
            value: "x is not a function",
            mechanism: { type: "generic", handled: false, data: { arg: "secreto" } },
            stacktrace: {
              frames: [
                {
                  filename: "/var/task/.next/server/chunks/1.js",
                  function: "guardar",
                  lineno: 3,
                  colno: 7,
                  in_app: true,
                  vars: { password: "secreto" },
                  context_line: "const clave = 'secreto'",
                  pre_context: ["secreto"],
                },
              ],
            },
          },
        ],
      },
    });

    const clean = cleanEvent(dirty);

    expect(JSON.stringify(clean)).not.toMatch(/secreto|yachaytech|190\.15|ana|correo/);
    expect(clean?.exception?.values).toEqual([
      {
        type: "TypeError",
        value: "x is not a function",
        mechanism: { type: "generic", handled: false },
        stacktrace: {
          frames: [
            {
              filename: "/var/task/.next/server/chunks/1.js",
              function: "guardar",
              lineno: 3,
              colno: 7,
              in_app: true,
            },
          ],
        },
      },
    ]);
  });

  it("debería limpiar también la causa de un error", () => {
    const clean = cleanEvent(
      event({
        exception: {
          values: [
            { type: "Error", value: `No existe ${EMAIL}` },
            { type: "Error", value: "No se pudo guardar" },
          ],
        },
      })
    );
    expect(clean?.exception?.values?.map(({ value }) => value)).toEqual([
      "No existe [oculto]",
      "No se pudo guardar",
    ]);
  });

  it("debería conservar la plantilla de la ruta solo si viene del servidor", () => {
    const transaction = "GET /[user]/profile";
    expect(cleanEvent(event({ transaction }))?.transaction).toBe(transaction);
    expect(
      cleanEvent(event({ platform: "javascript", transaction: "/ana/profile" }))?.transaction
    ).toBeUndefined();
  });

  it("debería ocultar la dirección de la página cuando aparece en la traza", () => {
    const frames = [
      { filename: "https://tutou.app/_next/static/chunks/1.js?dpl=1", function: "a" },
      { filename: "https://tutou.app/ana/profile?token=secreto", function: "b" },
    ];
    const clean = cleanEvent(
      event({ exception: { values: [{ type: "Error", value: "x", stacktrace: { frames } }] } })
    );
    expect(clean?.exception?.values?.[0].stacktrace?.frames?.map((f) => f.filename)).toEqual([
      "https://tutou.app/_next/static/chunks/1.js",
      "https://tutou.app/[oculto]",
    ]);
  });

  it("debería conservar lo que une cada archivo con su mapa de código", () => {
    const code_file = "https://tutou.app/_next/static/chunks/1.js";
    const image = { type: "sourcemap" as const, code_file: `${code_file}?dpl=1`, debug_id: "abc" };
    expect(cleanEvent(event({ debug_meta: { images: [image] } }))?.debug_meta).toEqual({
      images: [{ type: "sourcemap", code_file, debug_id: "abc" }],
    });
  });

  it("debería guardar el código del error que se muestra en pantalla", () => {
    const withDigest = (digest: string) =>
      cleanEvent(event(), { originalException: Object.assign(new Error("x"), { digest }) });
    expect(withDigest("2338291182")?.tags).toEqual({ digest: "2338291182" });
    expect(withDigest("2338291182@E12")?.tags).toEqual({ digest: "2338291182@E12" });
    expect(withDigest(EMAIL)?.tags).toBeUndefined();
  });

  it("no debería repetir en el navegador un error que ya envió el servidor", () => {
    const originalException = Object.assign(new Error("x"), { digest: "2338291182" });
    expect(cleanEvent(event({ platform: "javascript" }), { originalException })).toBeNull();
  });

  it.each([
    "NEXT_REDIRECT;replace;/home;307;",
    "NEXT_HTTP_ERROR_FALLBACK;404",
    "DYNAMIC_SERVER_USAGE",
    "BAILOUT_TO_CLIENT_SIDE_RENDERING",
  ])("debería descartar el control interno de Next: %s", (digest) => {
    const originalException = Object.assign(new Error("x"), { digest });
    expect(cleanEvent(event(), { originalException })).toBeNull();
    expect(
      cleanEvent(event({ exception: { values: [{ type: "Error", value: digest }] } }))
    ).toBeNull();
  });

  it("debería descartar un evento sin error", () => {
    expect(cleanEvent(event({ exception: undefined, message: "hola" }))).toBeNull();
  });
});

describe("cleanMessage", () => {
  it.each([
    [
      "Prisma con los datos de la consulta",
      "PrismaClientValidationError",
      `\nInvalid \`prisma.user.create()\` invocation:\n\n{ data: { email: "${EMAIL}" } }`,
    ],
    ["Prisma por el mensaje", "Error", `Invalid \`prisma.user.update()\` invocation: ${EMAIL}`],
    ["el adaptador", "DriverAdapterError", "UniqueConstraintViolation"],
    ["Postgres", "error", 'invalid input syntax for type uuid: "ana"'],
  ])("debería reemplazar entero un error de la base: %s", (_caso, type, message) => {
    expect(cleanMessage(type, message)).toBe("Error de la base de datos");
    expect(cleanMessage(type, message, "P2002")).toBe("Error de la base de datos (P2002)");
    expect(cleanMessage(type, message, "ECONNREFUSED")).toContain("(ECONNREFUSED)");
    expect(cleanMessage(type, message, EMAIL)).toBe("Error de la base de datos");
  });

  it.each([
    ["un correo", "Error", `No existe ${EMAIL}.`, /ficticio|yachaytech/],
    ["un teléfono", "Error", "WhatsApp +593 99 123 4567 no válido", /593|4567/],
    ["un token", "Error", "Token abcdef0123456789abcdef0123456789 vencido", /abcdef/],
    ["una dirección", "Error", "Falló https://meet.google.com/abc-defg-hij?u=ana", /abc-|ana/],
    ["una clave en la dirección", "Error", "Falló https://ana:clave@x.dev/a", /ana|clave/],
    ["una consulta relativa", "Error", "Falló /auth/reset?token=abc", /abc/],
    ["texto entre comillas", "SyntaxError", `Unexpected token 'h', "hola ana" is not valid JSON`, /ana/],
    ["comillas sin cerrar", "Error", 'No existe "Ana Pérez', /Ana|Pérez/],
    ["un nombre entre comillas simples", "Error", "No existe 'Ana Pérez'", /Ana|Pérez/],
    ["las líneas siguientes", "Error", "Hydration failed\n+ Ana Pérez", /Ana/],
    ["un objeto serializado", "ZodError", '[{"received":"ana"}]', /ana/],
  ])("debería ocultar %s", (_caso, type, message, secret) => {
    const clean = cleanMessage(type, message);
    expect(clean).not.toMatch(secret);
    expect(clean).toContain(message.includes("\n") ? "Hydration failed" : "[oculto]");
  });

  it.each([
    ["TypeError", "Cannot read properties of undefined (reading 'name')"],
    ["ReferenceError", "x is not defined"],
    ["Error", "Minified React error #418; visit the docs"],
    ["ChunkLoadError", "Failed to load chunk https://tutou.app/_next/static/chunks/1.js"],
  ])("debería conservar un mensaje útil: %s: %s", (type, message) => {
    expect(cleanMessage(type, message)).toBe(message);
  });
});

describe("SENTRY_OPTIONS", () => {
  it("debería enviar solo errores y no recoger datos por su cuenta", () => {
    expect(SENTRY_OPTIONS).toMatchObject({
      defaultIntegrations: false,
      maxBreadcrumbs: 0,
      sendClientReports: false,
      beforeSend: cleanEvent,
    });
    expect(SENTRY_OPTIONS).not.toHaveProperty("tracesSampleRate");
    expect(Object.values(SENTRY_OPTIONS.dataCollection).flat().some(Boolean)).toBe(false);
  });
});
