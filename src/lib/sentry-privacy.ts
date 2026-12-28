import type { ErrorEvent, EventHint, StackFrame } from "@sentry/nextjs";

/**
 * Qué puede salir hacia Sentry. Archivo puro.
 *
 * `cleanEvent` arma un evento nuevo solo con lo permitido, en vez de borrar lo
 * sensible: así, un campo que el SDK añada en otra versión tampoco sale.
 */

const HIDDEN = "[oculto]";

/** Errores de la base: su mensaje puede traer los datos de la consulta. */
const DATABASE_ERROR = /prisma|driveradapter|databaseerror|postgres/i;
const DATABASE_MESSAGE = /prisma|invocation|constraint|input syntax|raw query|relation "|column "/i;

/** Lo que Next.js lanza para redirigir, responder 404 o cambiar el modo de una página. */
const NEXT_CONTROL = /^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING|HANGING_PROMISE_REJECTION)/;

/** En estos errores del motor, lo que va entre comillas simples es código, no datos. */
const ENGINE_ERRORS = ["TypeError", "ReferenceError"];

type Failure = { digest?: unknown; code?: unknown };

function asFailure(value: unknown): Failure {
  return typeof value === "object" && value !== null ? value : {};
}

/** Conserva la ruta de los archivos de la app; de otra dirección, solo el dominio. */
function cleanUrl(url: string): string {
  const [, origin, path] = /^([a-z][\w+.-]*:\/\/[^/?#]*)([^?#]*)/i.exec(url) ?? [];
  if (!origin) return HIDDEN;
  const host = origin.replace(/\/\/.*@/, "//");
  return path.startsWith("/_next/") ? host + path : `${host}/${HIDDEN}`;
}

export function cleanMessage(type: string, message: string, code?: unknown): string {
  if (DATABASE_ERROR.test(type) || DATABASE_MESSAGE.test(message)) {
    const safeCode = typeof code === "string" && /^[A-Z0-9_]{4,20}$/.test(code) ? ` (${code})` : "";
    return `Error de la base de datos${safeCode}`;
  }

  // Los datos suelen ir después de la primera línea (Zod, React, HTML ajeno).
  let text = message.split(/[\r\n]/)[0].slice(0, 1000);
  if (/^\s*[[{<]/.test(text)) return HIDDEN;

  text = text
    .replace(/[a-z][\w+.-]*:\/\/[^\s"'`<>)]+/gi, cleanUrl)
    .replace(/[^\s"'`<>()=:,;]+@[^\s"'`<>(),;]+/g, HIDDEN)
    .replace(/"[^"]*("|$)/g, HIDDEN);
  if (!ENGINE_ERRORS.includes(type)) {
    text = text.replace(/(^|[\s(:=,])['`][^'`]*(['`]|$)/g, `$1${HIDDEN}`);
  }
  return text
    .replace(/\?[^\s]*=[^\s]*/g, `?${HIDDEN}`)
    .replace(/\b[\w-]{20,}\b/g, HIDDEN)
    .replace(/\+?\d[\d\s().-]{5,}\d/g, HIDDEN)
    .slice(0, 300);
}

/** En el navegador, el «archivo» de un script de la página es la dirección visitada. */
function cleanFile(file: string): string {
  return /^https?:/i.test(file) ? cleanUrl(file) : file.split("?")[0];
}

function cleanFrame(frame: StackFrame): StackFrame {
  const { filename, lineno, colno, in_app } = frame;
  return {
    filename: filename && cleanFile(filename),
    function: frame.function,
    lineno,
    colno,
    in_app,
  };
}

/** Relaciona cada archivo con su mapa de código, si algún día se suben a Sentry. */
function cleanDebugMeta(meta: ErrorEvent["debug_meta"]): ErrorEvent["debug_meta"] {
  const images = meta?.images?.flatMap((image) =>
    image.type === "sourcemap"
      ? [{ type: image.type, code_file: cleanFile(image.code_file), debug_id: image.debug_id }]
      : []
  );
  return images?.length ? { images } : undefined;
}

/** Para `beforeSend`. Devuelve `null` si no es un error de verdad. */
export function cleanEvent(event: ErrorEvent, hint: EventHint = {}): ErrorEvent | null {
  const { digest, code } = asFailure(hint.originalException);
  if (typeof digest === "string" && NEXT_CONTROL.test(digest)) return null;
  // Un error con `digest` ocurrió en el servidor, que ya lo envió con ese código.
  if (digest && event.platform === "javascript") return null;

  const exceptions = event.exception?.values;
  if (!exceptions?.length) return null;
  if (exceptions.some(({ value }) => value && NEXT_CONTROL.test(value))) return null;

  // El mismo «Código del error» que ve la persona en pantalla.
  const errorCode = typeof digest === "string" && /^\d+(@E\d+)?$/.test(digest) ? digest : undefined;

  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    // En el servidor es la plantilla de la ruta («GET /[user]/profile»). En el
    // navegador podría ser la dirección visitada.
    transaction: event.platform === "node" ? event.transaction : undefined,
    tags: errorCode ? { digest: errorCode } : undefined,
    debug_meta: cleanDebugMeta(event.debug_meta),
    exception: {
      values: exceptions.map(({ type, value, mechanism, stacktrace }) => ({
        type: type && /^[\w.$]{1,80}$/.test(type) ? type : "Error",
        value: value && cleanMessage(type ?? "", value, code),
        mechanism: mechanism && { type: mechanism.type, handled: mechanism.handled },
        stacktrace: stacktrace && { frames: stacktrace.frames?.map(cleanFrame) },
      })),
    },
  };
}

/** Opciones comunes al servidor y al navegador: solo errores, sin datos de la persona. */
export const SENTRY_OPTIONS = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  // Las integraciones por defecto añaden sesiones, trazas, clics, consola y la
  // petición. Cada lado enumera las que usa.
  defaultIntegrations: false as const,
  maxBreadcrumbs: 0,
  sendClientReports: false,
  // Desde la versión 11 el SDK recoge todo esto si no se dice lo contrario.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  },
  beforeSend: cleanEvent,
};
