import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CancelOpenSessionSchema,
  PublishOpenSessionFormSchema,
  PublishOpenSessionSchema,
} from "@/schemas/open-sessions";

// Lunes 9 de noviembre de 2026, 10:00 en Ecuador.
const NOW = new Date("2026-11-09T15:00:00.000Z");

const values = {
  courseId: 1,
  startsAt: "2026-11-12T15:00:00.000Z",
  duration: 60,
  price: 2.5,
  capacity: 10,
  topic: "Repaso del parcial",
  online: false,
  place: "Biblioteca",
};
const formValues = {
  courseId: "1",
  startsAt: "2026-11-12T15:00:00.000Z",
  duration: "60",
  price: "2.50",
  capacity: "10",
  topic: "Repaso del parcial",
  online: false,
  place: "Biblioteca",
  meetingUrl: "",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const isValid = (overrides: object) =>
  PublishOpenSessionSchema.safeParse({ ...values, ...overrides }).success;

describe("publicar una tutoría abierta", () => {
  it.each([
    ["cupo de 2", { capacity: 2 }, true],
    ["cupo de 40", { capacity: 40 }, true],
    ["cupo de 1", { capacity: 1 }, false],
    ["cupo de 41", { capacity: 41 }, false],
    ["cupo con decimales", { capacity: 2.5 }, false],
    ["precio 0", { price: 0 }, true],
    ["precio máximo de la columna", { price: 999.99 }, true],
    ["precio que no cabe en la columna", { price: 1000 }, false],
    ["precio negativo", { price: -1 }, false],
    ["precio con tres decimales", { price: 2.555 }, false],
    ["precio ausente", { price: undefined }, false],
    ["precio nulo", { price: null }, false],
    ["precio NaN", { price: NaN }, false],
    ["duración de 45 min", { duration: 45 }, false],
    ["duración de 3 h", { duration: 180 }, true],
    ["tema solo con espacios", { topic: "        " }, false],
    ["presencial sin lugar", { place: undefined }, false],
    ["presencial con el lugar vacío", { place: "   " }, false],
    ["online con enlace https", { online: true, meetingUrl: "https://meet.example/a" }, true],
    ["online sin enlace", { online: true }, false],
    ["online con enlace http", { online: true, meetingUrl: "http://meet.example/a" }, false],
    ["online con javascript:", { online: true, meetingUrl: "javascript:alert(1)" }, false],
    ["12 h antes", { startsAt: "2026-11-10T03:00:00.000Z" }, true],
    ["11 h antes", { startsAt: "2026-11-10T02:00:00.000Z" }, false],
    ["14 días antes", { startsAt: "2026-11-23T15:00:00.000Z" }, true],
    ["14 días y 1 h antes", { startsAt: "2026-11-23T16:00:00.000Z" }, false],
    ["a las 7:00 de Ecuador", { startsAt: "2026-11-12T12:00:00.000Z" }, false],
    ["a y media", { startsAt: "2026-11-12T15:30:00.000Z" }, false],
    ["fecha inválida", { startsAt: "mañana" }, false],
  ])("%s → válido: %s", (_caso, overrides, expected) => {
    expect(isValid(overrides)).toBe(expected);
  });

  it("no debería conservar el enlace de una sesión presencial", () => {
    const parsed = PublishOpenSessionSchema.parse({
      ...values,
      meetingUrl: "https://meet.example/a",
    });
    expect(parsed).not.toHaveProperty("meetingUrl");
  });
});

describe("formulario para publicar", () => {
  const errorsOf = (overrides: object) => {
    const parsed = PublishOpenSessionFormSchema.safeParse({ ...formValues, ...overrides });
    return parsed.success ? {} : parsed.error.flatten().fieldErrors;
  };

  it("debería convertir los textos en lo que espera la acción", () => {
    expect(PublishOpenSessionFormSchema.parse({ ...formValues, price: "2,50" })).toEqual(values);
  });

  it("debería distinguir el precio vacío del 0 escrito a propósito", () => {
    expect(errorsOf({ price: "" })).toEqual({
      price: ["Escribe el precio por persona. Si es gratis, escribe 0."],
    });
    expect(errorsOf({ price: "0" })).toEqual({});
  });

  it.each(["dos", "1e2", "-1", "2.5.0", "$2"])("debería rechazar el precio «%s»", (price) => {
    expect(errorsOf({ price })).toHaveProperty("price");
  });

  it("debería marcar a la vez todo lo que falta", () => {
    const empty = { courseId: "", startsAt: "", price: "", capacity: "", topic: "", place: "" };
    expect(Object.keys(errorsOf(empty)).sort()).toEqual(Object.keys(empty).sort());
  });
});

describe("motivo de cancelación", () => {
  it("debería ser opcional y tener un tope", () => {
    const isValidReason = (reason?: string) =>
      CancelOpenSessionSchema.safeParse({ openSessionId: 1, reason }).success;
    expect(isValidReason()).toBe(true);
    expect(isValidReason("")).toBe(true);
    expect(isValidReason("a".repeat(200))).toBe(true);
    expect(isValidReason("a".repeat(201))).toBe(false);
  });
});
