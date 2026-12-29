import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { activeAccountWhere } from "@/lib/account-status";
import { resolveSessionPrice, getActiveMentorIds } from "@/lib/mentors";
import { newSessionTutorNotificationEmail } from "@/lib/mail";
import { redirect } from "next/navigation";
import {
  getDeclaredMinutes,
  listFreeSlots,
  overlapsBusy,
} from "@/lib/tutor-availability";
import { getTutorRatingSummaries } from "@/data/ratings";
import { appDateTimeToUtc, appSlotToUtcSlot, getAppDayOfWeek, getAppHour } from "@/lib/app-time";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { IndividualSessionActionSchema } from "@/schemas";
import type { SessionModality } from "@/lib/session-modality";

vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: vi.fn() },
    course: { findUnique: vi.fn() },
    tutorCourse: { findFirst: vi.fn(), findMany: vi.fn() },
    tutorAvailability: { findMany: vi.fn() },
    individualSession: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    openSession: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/mentors", () => ({
  resolveSessionPrice: vi.fn(),
  getActiveMentorIds: vi.fn(),
}));
vi.mock("@/lib/mail", () => ({ newSessionTutorNotificationEmail: vi.fn() }));
vi.mock("@/data/ratings", () => ({ getTutorRatingSummaries: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const NOW = new Date("2026-11-09T15:00:00.000Z");
// Lunes 16 de noviembre de 2026, 10:00 en Ecuador = 15:00 UTC.
const SESSION_AT = "2026-11-16T15:00:00.000Z";

const request = (overrides: Partial<Parameters<typeof requestIndividualSession>[0]> = {}) =>
  requestIndividualSession({
    studentId: "student1",
    tutorId: "tutor1",
    courseId: 7,
    sessionDateTime: SESSION_AT,
    duration: 60,
    price: 5,
    place: "Biblioteca",
    online: false,
    topic: "Integrales por partes",
    ...overrides,
  });

/** Franja `[from, to)` en hora de Ecuador (0 = domingo), como se guarda: una fila UTC por hora. */
const hours = (dayOfWeek: number, from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) =>
    appSlotToUtcSlot({ dayOfWeek, timeSlot: from + i })
  );

/** Las 168 horas de la semana declaradas. */
const EVERY_HOUR = Array.from({ length: 7 * 24 }, (_, i) => ({
  dayOfWeek: Math.floor(i / 24),
  timeSlot: i % 24,
}));

const declare = (...availability: { dayOfWeek: number; timeSlot: number }[]) =>
  vi.mocked(db.tutorAvailability.findMany).mockResolvedValue(availability as any);

/** Fila de `tutorCourse.findFirst` para un tutor con la modalidad dada. */
const tutorCourseWith = (sessionModality: SessionModality) =>
  ({ id: 1, tutor: { sessionModality } }) as any;

describe("disponibilidad del tutor", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("debería consultar solo las horas de ese tutor", async () => {
    declare(...hours(1, 10, 12));

    await getDeclaredMinutes("tutor1", SESSION_AT);

    expect(db.tutorAvailability.findMany).toHaveBeenCalledWith({
      where: { tutorId: "tutor1" },
      select: { dayOfWeek: true, timeSlot: true },
    });
  });

  it.each([
    ["al inicio de la franja", hours(1, 10, 12), "2026-11-16T15:00:00.000Z", 120],
    ["en la segunda hora de la franja", hours(1, 10, 12), "2026-11-16T16:00:00.000Z", 60],
    ["a mitad de una hora", hours(1, 10, 12), "2026-11-16T16:30:00.000Z", 30],
    ["en una sola hora", hours(1, 10, 11), "2026-11-16T15:00:00.000Z", 60],
    ["justo al terminar esa hora", hours(1, 10, 11), "2026-11-16T16:00:00.000Z", 0],
    ["antes de la franja", hours(1, 10, 12), "2026-11-16T14:00:00.000Z", 0],
    ["sin importar el orden de las filas", hours(1, 10, 14).reverse(), "2026-11-16T16:00:00.000Z", 180],
    ["en franjas con un hueco", [...hours(1, 10, 12), ...hours(1, 14, 16)], "2026-11-16T16:00:00.000Z", 60],
    ["a la misma hora de otro día", hours(2, 10, 12), "2026-11-16T15:00:00.000Z", 0],
    // Lunes 23 y martes 00 UTC: seguidas hasta el martes 01:00 UTC.
    [
      "al cruzar la medianoche UTC",
      [{ dayOfWeek: 1, timeSlot: 23 }, { dayOfWeek: 2, timeSlot: 0 }],
      "2026-11-16T23:00:00.000Z",
      120,
    ],
    // Sábado 23 y domingo 00 UTC: seguidas hasta el domingo 01:00 UTC.
    [
      "al cruzar de sábado a domingo UTC",
      [{ dayOfWeek: 6, timeSlot: 23 }, { dayOfWeek: 0, timeSlot: 0 }],
      "2026-11-14T23:00:00.000Z",
      120,
    ],
    ["en la última hora del día (23:00)", hours(1, 22, 24), "2026-11-17T04:00:00.000Z", 60],
    ["sin horas", [], SESSION_AT, 0],
  ])("debería contar los minutos declarados %s", async (_caso, availability, start, minutes) => {
    declare(...availability);

    expect(await getDeclaredMinutes("tutor1", start)).toBe(minutes);
  });

  it("debería terminar aunque toda la semana esté declarada", async () => {
    declare(...EVERY_HOUR);

    expect(await getDeclaredMinutes("tutor1", SESSION_AT)).toBe(Infinity);
  });
});

describe("hora de Ecuador de punta a punta", () => {
  // Calendario de noviembre de 2026: el 15 es domingo. Igual que <Calendar>,
  // el día elegido llega como medianoche LOCAL del navegador.
  const calendarDay = (dayOfWeek: number) => new Date(2026, 10, 15 + dayOfWeek);

  it("debería aceptar en el servidor cada hora declarada en Ecuador, y no la siguiente", async () => {
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
      for (let hour = 0; hour < 24; hour++) {
        // El tutor declara la hora en Ecuador; se guarda en UTC.
        declare(...hours(dayOfWeek, hour, hour + 1));

        // El estudiante elige el mismo día y la misma hora (o la siguiente) en Ecuador.
        for (const offset of [0, 1]) {
          const day = calendarDay(dayOfWeek + Math.floor((hour + offset) / 24));
          const at = appDateTimeToUtc(day, (hour + offset) % 24);

          expect(getAppDayOfWeek(at)).toBe((dayOfWeek + Math.floor((hour + offset) / 24)) % 7);
          expect(getAppHour(at)).toBe((hour + offset) % 24);
          expect(await getDeclaredMinutes("tutor1", at)).toBe(offset === 0 ? 60 : 0);
        }
      }
    }
  });

  it("debería guardar el domingo 22:00 de Ecuador como lunes 03:00 UTC", () => {
    const at = appDateTimeToUtc(calendarDay(0), 22);

    expect(at.toISOString()).toBe("2026-11-16T03:00:00.000Z");
    expect(appSlotToUtcSlot({ dayOfWeek: 0, timeSlot: 22 })).toEqual({ dayOfWeek: 1, timeSlot: 3 });
  });
});

describe("Server Actions - requestIndividualSession", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.mocked(auth).mockResolvedValue({ user: { id: "student1" } } as any);
    vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(tutorCourseWith("BOTH"));
    declare(...EVERY_HOUR);
    vi.mocked(db.individualSession.findFirst).mockResolvedValue(null);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([]);
    vi.mocked(db.openSession.findMany).mockResolvedValue([]);
    vi.mocked(db.individualSession.create).mockResolvedValue({ id: 42 } as any);
    vi.mocked(resolveSessionPrice).mockResolvedValue({ price: 5 } as any);
    vi.mocked(db.user.findUnique).mockResolvedValue(null);
    vi.mocked(newSessionTutorNotificationEmail).mockResolvedValue({ ok: true });
    vi.mocked(db.$transaction).mockImplementation((async (fn: any) =>
      fn({ ...db, $executeRaw: vi.fn() })) as any);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("debería rechazar una solicitud sin sesión activa", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    const result = await request();

    expect(result).toEqual({ error: "Usuario NO AUTORIZADO" });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  it("debería rechazar que el estudiante se solicite a sí mismo", async () => {
    const result = await request({ tutorId: "student1" });

    expect(result).toEqual({ error_message: "No puedes solicitarte una tutoría a ti mismo" });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  it("debería rechazar un tutor que no da el curso", async () => {
    vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(null);

    const result = await request();

    expect(db.tutorCourse.findFirst).toHaveBeenCalledWith({
      where: { tutorId: "tutor1", courseId: 7, tutor: activeAccountWhere(NOW) },
      select: { id: true, tutor: { select: { sessionModality: true } } },
    });
    expect(result).toEqual({
      error_message: "Este tutor no ofrece tutorías para el curso elegido",
    });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  it("debería rechazar un horario que el tutor no declaró", async () => {
    declare(...hours(1, 12, 14));

    const result = await request();

    expect(result).toEqual({
      error_message: "El tutor no tiene disponibilidad en el horario elegido",
    });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  describe("la sesión entera dentro de lo declarado", () => {
    const TOO_LONG = {
      error_message:
        "La tutoría terminaría fuera del horario disponible del tutor. Elige una duración más corta u otra hora de inicio",
    };
    // Lunes 11:00 en Ecuador: la segunda hora de la franja de 10:00 a 12:00.
    const AT_11 = "2026-11-16T16:00:00.000Z";

    it.each([
      ["60 min en la única hora declarada", hours(1, 11, 12), AT_11, 60],
      ["60 min desde la segunda hora", hours(1, 10, 12), AT_11, 60],
      ["120 min desde el inicio de la franja", hours(1, 10, 12), SESSION_AT, 120],
      ["120 min en medio de una franja más larga", hours(1, 10, 14), AT_11, 120],
      ["60 min desde las 23:00", hours(1, 22, 24), "2026-11-17T04:00:00.000Z", 60],
      // Sábado 18:00 en Ecuador = 23:00 UTC; termina el domingo 01:00 UTC.
      ["120 min al cruzar de sábado a domingo UTC", hours(6, 18, 20), "2026-11-14T23:00:00.000Z", 120],
    ])("debería aceptar %s", async (_caso, availability, sessionDateTime, duration) => {
      declare(...availability);

      expect(await request({ sessionDateTime, duration })).toBeUndefined();
      expect(db.individualSession.create).toHaveBeenCalled();
    });

    it.each([
      ["90 min en la única hora declarada", hours(1, 11, 12), AT_11, 90],
      ["90 min desde la segunda hora", hours(1, 10, 12), AT_11, 90],
      ["120 min desde la segunda hora", hours(1, 10, 12), AT_11, 120],
      ["180 min con un hueco entre franjas", [...hours(1, 10, 12), ...hours(1, 14, 16)], SESSION_AT, 180],
      ["120 min desde las 23:00", hours(1, 22, 24), "2026-11-17T04:00:00.000Z", 120],
      ["una duración enorme", hours(1, 10, 12), SESSION_AT, Number.MAX_SAFE_INTEGER],
    ])("debería rechazar %s", async (_caso, availability, sessionDateTime, duration) => {
      declare(...availability);

      expect(await request({ sessionDateTime, duration })).toEqual(TOO_LONG);
      expect(db.individualSession.create).not.toHaveBeenCalled();
    });

    it("debería aceptar exactamente lo que se ofrece, para cada hora y duración", async () => {
      const availability = [
        ...hours(1, 10, 14), ...hours(1, 22, 24), // lunes: hasta el final del día
        ...hours(3, 8, 9), ...hours(3, 14, 16), // miércoles: una hora suelta y un hueco
        ...hours(6, 18, 22), // sábado: cruza al domingo UTC
      ];
      const durations = [45, 60, 90, 120, 150];
      // Miércoles 15:00–16:00 en Ecuador, ya aceptada.
      const accepted = { start: new Date("2026-11-11T20:00:00.000Z"), duration: 60 };
      declare(...availability);
      vi.mocked(db.individualSession.findMany).mockResolvedValue([
        { tutorId: "tutor1", sessionDateTime: accepted.start, duration: accepted.duration },
      ] as any);

      const offered = listFreeSlots({ availability, durations, busy: [accepted], now: NOW }).flatMap(
        (slot) => slot.durations.map((duration) => `${slot.start.toISOString()} ${duration}`)
      );
      const taken: string[] = [];
      for (let hour = 0; hour <= 15 * 24; hour++) {
        const sessionDateTime = new Date(NOW.getTime() + hour * 3_600_000).toISOString();
        for (const duration of durations) {
          if ((await request({ sessionDateTime, duration })) === undefined) {
            taken.push(`${sessionDateTime} ${duration}`);
          }
        }
      }

      expect(offered).toContain("2026-11-16T16:00:00.000Z 150");
      expect(offered).not.toContain("2026-11-11T19:00:00.000Z 90");
      expect(taken).toEqual(offered);
    });
  });

  it("debería rechazar una solicitud duplicada pendiente o aceptada", async () => {
    vi.mocked(db.individualSession.findFirst).mockResolvedValue({ id: 3 } as any);

    const result = await request();

    expect(db.individualSession.findFirst).toHaveBeenCalledWith({
      where: {
        studentId: "student1",
        tutorId: "tutor1",
        sessionDateTime: new Date(SESSION_AT),
        status: { in: ["requested", "accepted"] },
      },
      select: { id: true },
    });
    expect(result).toEqual({
      error_message: "Ya tienes una solicitud con este tutor para ese mismo horario",
    });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  it("debería rechazar un horario que choca con una sesión aceptada del tutor", async () => {
    // Sesión aceptada de 2 h que empezó una hora antes (09:00 en Ecuador).
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      { tutorId: "tutor1", sessionDateTime: new Date("2026-11-16T14:00:00.000Z"), duration: 120 },
    ] as any);

    const result = await request();

    expect(db.individualSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tutorId: { in: ["tutor1"] }, status: "accepted" }),
      })
    );
    expect(result).toEqual({
      error_message: "El tutor ya tiene otra tutoría en ese horario",
    });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  it("debería aceptar un horario justo después de una sesión aceptada", async () => {
    // Sesión aceptada de 1 h que termina a las 10:00 en Ecuador.
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      { tutorId: "tutor1", sessionDateTime: new Date("2026-11-16T14:00:00.000Z"), duration: 60 },
    ] as any);

    const result = await request();

    expect(result).toBeUndefined();
    expect(db.individualSession.create).toHaveBeenCalled();
  });

  it("debería devolver el mensaje del primer error de validación", async () => {
    const result = await request({ topic: "x".repeat(101) });

    expect(result).toEqual({ error_message: "Máximo 100 caracteres" });
    expect(db.individualSession.create).not.toHaveBeenCalled();
  });

  it("no debería devolver el objeto de error si falla la base", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(db.individualSession.create).mockRejectedValue(new Error("connection lost"));

    const result = await request();

    expect(result).toEqual({
      error_message: "Hubo un error en el sistema. Contacta con los administradores por favor",
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("debería confirmar la solicitud aunque el correo al tutor no se envíe", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(db.user.findUnique).mockResolvedValue({
      email: "tutor@yachaytech.edu.ec",
      firstname: "Ana",
    } as any);
    vi.mocked(newSessionTutorNotificationEmail).mockResolvedValue({
      ok: false,
      error: "quota exceeded",
    });

    const result = await request();

    expect(db.individualSession.create).toHaveBeenCalled();
    expect(newSessionTutorNotificationEmail).toHaveBeenCalledWith(
      "tutor@yachaytech.edu.ec",
      "Ana",
      "Integrales por partes",
      SESSION_AT
    );
    expect(consoleError).toHaveBeenCalled();
    expect(result).toBeUndefined();
    expect(redirect).toHaveBeenCalledWith("/request/42");
  });

  it("debería confirmar la solicitud aunque el correo al tutor lance", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(db.user.findUnique).mockRejectedValue(new Error("timeout"));

    const result = await request();

    expect(result).toBeUndefined();
    expect(redirect).toHaveBeenCalledWith("/request/42");
  });

  it("debería guardar \"Virtual\" como lugar de toda sesión en línea", async () => {
    await request({ online: true, place: "Online" });

    expect(db.individualSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ online: true, place: "Virtual" }),
      select: { id: true },
    });
  });

  it("debería rechazar una solicitud online a un tutor solo presencial", async () => {
    vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(tutorCourseWith("IN_PERSON"));

    const result = await request({ online: true });

    expect(result).toEqual({ error_message: "Este tutor solo ofrece tutorías presenciales" });
    expect(db.tutorAvailability.findMany).not.toHaveBeenCalled();
    expect(db.individualSession.create).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("debería rechazar una solicitud presencial a un tutor solo online", async () => {
    vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(tutorCourseWith("ONLINE"));

    const result = await request({ online: false });

    expect(result).toEqual({ error_message: "Este tutor solo ofrece tutorías online" });
    expect(db.individualSession.create).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "debería aceptar online=%s con un tutor online y presencial",
    async (online) => {
      vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(tutorCourseWith("BOTH"));

      const result = await request({ online });

      expect(result).toBeUndefined();
      expect(db.individualSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ online }),
        select: { id: true },
      });
      expect(redirect).toHaveBeenCalledWith("/request/42");
    }
  );

  it("debería aceptar una solicitud online a un tutor solo online", async () => {
    vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(tutorCourseWith("ONLINE"));

    const result = await request({ online: true });

    expect(result).toBeUndefined();
    expect(db.individualSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ online: true, place: "Virtual" }),
      select: { id: true },
    });
  });

  it("debería aceptar una solicitud presencial a un tutor solo presencial", async () => {
    vi.mocked(db.tutorCourse.findFirst).mockResolvedValue(tutorCourseWith("IN_PERSON"));

    const result = await request({ online: false });

    expect(result).toBeUndefined();
    expect(db.individualSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ online: false, place: "Biblioteca" }),
      select: { id: true },
    });
  });

  it("debería crear la sesión cuando todo cuadra, con el estudiante de la sesión", async () => {
    await request({ studentId: "otro-estudiante" });

    expect(db.individualSession.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        studentId: "student1",
        tutorId: "tutor1",
        courseId: 7,
        price: 5,
        status: "requested",
      }),
      select: { id: true },
    });
  });

  it("debería comprobar y crear con el cliente de la transacción, después del candado del tutor", async () => {
    const calls: string[] = [];
    const step = (name: string, value: unknown) =>
      vi.fn(async () => {
        calls.push(name);
        return value;
      });
    const tx = {
      $executeRaw: step("candado", 1),
      individualSession: {
        findFirst: step("duplicado", null),
        findMany: step("choque", []),
        create: step("crear", { id: 42 }),
      },
      openSession: { findMany: vi.fn(async () => []) },
      tutorCourse: db.tutorCourse,
      tutorAvailability: db.tutorAvailability,
    };
    vi.mocked(db.$transaction).mockImplementation((async (fn: any) => {
      const result = await fn(tx);
      calls.push("fin de la transacción");
      return result;
    }) as any);
    vi.mocked(db.user.findUnique).mockImplementation((async () => {
      calls.push("aviso al tutor");
      return null;
    }) as any);

    await request();

    expect(calls).toEqual([
      "candado",
      "duplicado",
      "choque",
      "crear",
      "fin de la transacción",
      "aviso al tutor",
    ]);
    const [sql, key] = tx.$executeRaw.mock.calls[0] as any;
    expect(sql.join("?")).toContain("pg_advisory_xact_lock");
    expect(key).toContain("tutor1");
    expect(db.individualSession.findFirst).not.toHaveBeenCalled();
    expect(db.individualSession.findMany).not.toHaveBeenCalled();
    expect(db.individualSession.create).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/request/42");
  });

  describe("límites de la reserva", () => {
    const HORIZON_ERROR = "Solo puedes solicitar tutorías para los próximos 14 días";
    const START_ERROR =
      "La tutoría debe empezar a una hora en punto, entre las 8:00 y las 23:00 (hora de Ecuador)";

    it.each([
      ["justo a 3 horas", "2026-11-09T18:00:00.000Z"],
      ["justo a 14 días", "2026-11-23T15:00:00.000Z"],
      ["a las 08:00 de Ecuador", "2026-11-16T13:00:00.000Z"],
      ["a las 23:00 de Ecuador", "2026-11-17T04:00:00.000Z"],
    ])("debería aceptar una sesión %s", async (_caso, sessionDateTime) => {
      expect(await request({ sessionDateTime })).toBeUndefined();
      expect(db.individualSession.create).toHaveBeenCalled();
    });

    it("debería rechazar una sesión a menos de 3 horas", async () => {
      vi.setSystemTime(new Date(NOW.getTime() + 1));

      expect(await request({ sessionDateTime: "2026-11-09T18:00:00.000Z" })).toEqual({
        error_message: "Debes solicitar la tutoría con 3 horas de anticipación",
      });
      expect(db.individualSession.create).not.toHaveBeenCalled();
    });

    it.each([
      ["a 14 días y una hora", "2026-11-23T16:00:00.000Z", HORIZON_ERROR],
      ["a las 07:00 de Ecuador", "2026-11-16T12:00:00.000Z", START_ERROR],
      ["a las 00:00 de Ecuador", "2026-11-17T05:00:00.000Z", START_ERROR],
      ["a la media hora", "2026-11-16T15:30:00.000Z", START_ERROR],
      ["con segundos", "2026-11-16T15:00:01.000Z", START_ERROR],
      ["con milisegundos", "2026-11-16T15:00:00.001Z", START_ERROR],
    ])("debería rechazar una sesión %s", async (_caso, sessionDateTime, message) => {
      expect(await request({ sessionDateTime })).toEqual({ error_message: message });
      expect(db.tutorAvailability.findMany).not.toHaveBeenCalled();
      expect(db.individualSession.create).not.toHaveBeenCalled();
    });

    it("debería aceptar todo lo que ofrece la pantalla y nada más, hora por hora", () => {
      // Con la hora en punto el último horario cae justo en el límite de 14 días.
      for (const now of [NOW, new Date("2026-11-09T15:20:30.500Z")]) {
        vi.setSystemTime(now);
        const offered = listFreeSlots({
          availability: EVERY_HOUR,
          durations: [60],
          busy: [],
          now,
        }).map((s) => s.start.toISOString());

        const accepted: string[] = [];
        for (let hour = 0; hour <= 16 * 24; hour++) {
          const sessionDateTime = new Date(NOW.getTime() + hour * 3_600_000).toISOString();
          const { success } = IndividualSessionActionSchema.safeParse({
            tutorId: "tutor1",
            courseId: 7,
            sessionDateTime,
            duration: 60,
            online: true,
            topic: "Integrales por partes",
          });
          if (success) accepted.push(sessionDateTime);
        }

        expect(offered.length).toBeGreaterThan(0);
        expect(accepted).toEqual(offered);
      }
    });
  });
});

describe("horarios libres", () => {
  // Lunes 9 de noviembre de 2026, 10:00 en Ecuador.
  const now = new Date("2026-11-09T15:00:00.000Z");
  // Franja declarada: lunes 19:00–21:00 en Ecuador = martes 00:00–02:00 UTC.
  const availability = hours(1, 19, 21);
  const durations = [60];

  it("debería ofrecer cada hora declarada", () => {
    const slots = listFreeSlots({ availability, durations, busy: [], now, horizonDays: 7 });

    expect(slots.map((s) => s.start.toISOString())).toEqual([
      "2026-11-10T00:00:00.000Z",
      "2026-11-10T01:00:00.000Z",
    ]);
  });

  it("debería respetar las 3 horas de anticipación", () => {
    // A las 17:00 en Ecuador, las 19:00 quedan a 2 h: solo sirven las 20:00, justo a 3 h.
    const fivePm = new Date("2026-11-09T22:00:00.000Z");

    const slots = listFreeSlots({ availability, durations, busy: [], now: fivePm, horizonDays: 7 });

    expect(slots.map((s) => s.start.toISOString())).toEqual(["2026-11-10T01:00:00.000Z"]);
  });

  it("debería quitar las horas ocupadas por una sesión aceptada", () => {
    const busy = [{ start: new Date("2026-11-10T00:00:00.000Z"), duration: 60 }];

    const slots = listFreeSlots({ availability, durations, busy, now, horizonDays: 7 });

    expect(slots.map((s) => s.start.toISOString())).toEqual(["2026-11-10T01:00:00.000Z"]);
  });

  it("no debería ofrecer horas fuera de 08:00–23:00 en Ecuador", () => {
    const early = hours(2, 5, 7);

    expect(listFreeSlots({ availability: early, durations, busy: [], now, horizonDays: 7 })).toEqual([]);
  });

  describe("duraciones que caben", () => {
    const offered = (
      options: Partial<Parameters<typeof listFreeSlots>[0]> & { durations: number[] }
    ) =>
      listFreeSlots({ availability, busy: [], now, horizonDays: 7, ...options }).map((s) => [
        s.start.toISOString(),
        s.durations,
      ]);

    it("debería ofrecer en la segunda hora solo lo que termina dentro de la franja", () => {
      expect(offered({ durations: [45, 60, 90, 120] })).toEqual([
        ["2026-11-10T00:00:00.000Z", [45, 60, 90, 120]],
        ["2026-11-10T01:00:00.000Z", [45, 60]],
      ]);
    });

    it("debería ofrecer 30 y 60 min a las 19:00, y nada a las 18:00, si solo declaró de 19:00 a 20:00", () => {
      expect(offered({ availability: hours(1, 19, 20), durations: [30, 60, 90, 120] })).toEqual([
        ["2026-11-10T00:00:00.000Z", [30, 60]],
      ]);
    });

    it("debería ocultar la hora en la que no cabe ninguna duración", () => {
      expect(offered({ durations: [90, 120] })).toEqual([["2026-11-10T00:00:00.000Z", [90, 120]]]);
      expect(offered({ durations: [180] })).toEqual([]);
      expect(offered({ durations: [] })).toEqual([]);
    });

    it("debería limitar la duración con la próxima sesión aceptada", () => {
      const joined = hours(1, 19, 23);
      const busy = [{ start: new Date("2026-11-10T02:00:00.000Z"), duration: 60 }];

      expect(offered({ availability: joined, busy, durations: [60, 120, 180] })).toEqual([
        ["2026-11-10T00:00:00.000Z", [60, 120]],
        ["2026-11-10T01:00:00.000Z", [60]],
        ["2026-11-10T03:00:00.000Z", [60]],
      ]);
    });

    it("debería ofrecer solo 1 h a las 23:00, la última hora del día", () => {
      // Lunes 22:00–24:00 en Ecuador.
      expect(offered({ availability: hours(1, 22, 24), durations: [60, 120] })).toEqual([
        ["2026-11-10T03:00:00.000Z", [60, 120]],
        ["2026-11-10T04:00:00.000Z", [60]],
      ]);
    });
  });

  it("debería detectar solapes sin contar los bordes", () => {
    const busy = [{ start: new Date("2026-11-16T15:00:00.000Z"), duration: 90 }];

    expect(overlapsBusy(new Date("2026-11-16T16:00:00.000Z"), 60, busy)).toBe(true);
    expect(overlapsBusy(new Date("2026-11-16T14:00:00.000Z"), 60, busy)).toBe(false);
    expect(overlapsBusy(new Date("2026-11-16T16:30:00.000Z"), 60, busy)).toBe(false);
  });
});

describe("Server Actions - getCourseSlots", () => {
  const tutorRow = (overrides: Record<string, unknown> = {}) => ({
    tutor: {
      id: "tutor1",
      firstname: "Ana",
      lastname: "Pérez",
      description: null,
      image: null,
      sessionModality: "IN_PERSON",
      tutor_pricing: [{ duration: 60, price: { toNumber: () => 5 } }],
      availabilities: hours(1, 19, 21),
      ...overrides,
    },
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.mocked(auth).mockResolvedValue({ user: { id: "student1" } } as any);
    vi.mocked(db.tutorCourse.findMany).mockResolvedValue([]);
    vi.mocked(db.course.findUnique).mockResolvedValue({ isLeveling: false } as any);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([]);
    vi.mocked(db.openSession.findMany).mockResolvedValue([]);
    vi.mocked(getActiveMentorIds).mockResolvedValue(new Set());
    vi.mocked(getTutorRatingSummaries).mockResolvedValue(new Map());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debería rechazar sin sesión activa", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    await expect(getCourseSlots(7)).rejects.toThrow("Unauthorized");
    expect(db.tutorCourse.findMany).not.toHaveBeenCalled();
  });

  it("debería excluir al usuario actual, a cuentas inactivas y a tutores sin horario o sin precios", async () => {
    await getCourseSlots(7);

    expect(db.tutorCourse.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          courseId: 7,
          tutorId: { not: "student1" },
          tutor: {
            ...activeAccountWhere(NOW),
            availabilities: { some: {} },
            tutor_pricing: { some: {} },
          },
        },
      })
    );
  });

  it("debería devolver los horarios libres con el tutor, su modalidad y su calificación", async () => {
    vi.mocked(db.tutorCourse.findMany).mockResolvedValue([tutorRow()] as any);
    vi.mocked(getTutorRatingSummaries).mockResolvedValue(
      new Map([["tutor1", { rating: 4.5, reviews: 2 }]])
    );

    const result = await getCourseSlots(7);

    expect(result.tutors).toEqual([
      {
        id: "tutor1",
        name: "Ana Pérez",
        nameInitials: "AP",
        image: null,
        description: null,
        sessionModality: "IN_PERSON",
        isMentor: false,
        pricing: [{ duration: 60, price: "5.00" }],
        rating: 4.5,
        reviews: 2,
      },
    ]);
    expect(result.slots).toEqual([
      { start: "2026-11-10T00:00:00.000Z", tutors: [{ id: "tutor1", durations: [60] }] },
      { start: "2026-11-10T01:00:00.000Z", tutors: [{ id: "tutor1", durations: [60] }] },
      { start: "2026-11-17T00:00:00.000Z", tutors: [{ id: "tutor1", durations: [60] }] },
      { start: "2026-11-17T01:00:00.000Z", tutors: [{ id: "tutor1", durations: [60] }] },
    ]);
  });

  it("debería incluir en cada hora solo a los tutores con una duración que cabe", async () => {
    const price = { toNumber: () => 5 };
    vi.mocked(db.tutorCourse.findMany).mockResolvedValue([
      tutorRow({ tutor_pricing: [{ duration: 60, price }, { duration: 120, price }] }),
      tutorRow({ id: "tutor2", tutor_pricing: [{ duration: 120, price }] }),
      tutorRow({ id: "tutor3", tutor_pricing: [{ duration: 150, price }] }),
    ] as any);

    const result = await getCourseSlots(7);

    expect(result.tutors.map((t) => t.id)).toEqual(["tutor1", "tutor2"]);
    expect(result.slots.slice(0, 2)).toEqual([
      {
        start: "2026-11-10T00:00:00.000Z",
        tutors: [
          { id: "tutor1", durations: [60, 120] },
          { id: "tutor2", durations: [120] },
        ],
      },
      { start: "2026-11-10T01:00:00.000Z", tutors: [{ id: "tutor1", durations: [60] }] },
    ]);
  });

  it("debería descontar las sesiones aceptadas del tutor", async () => {
    vi.mocked(db.tutorCourse.findMany).mockResolvedValue([tutorRow()] as any);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      { tutorId: "tutor1", sessionDateTime: new Date("2026-11-10T00:00:00.000Z"), duration: 120 },
    ] as any);

    const result = await getCourseSlots(7);

    expect(result.slots.map((s) => s.start)).toEqual([
      "2026-11-17T00:00:00.000Z",
      "2026-11-17T01:00:00.000Z",
    ]);
  });

  it("debería mostrar gratis a un mentor en un curso de nivelación", async () => {
    vi.mocked(db.tutorCourse.findMany).mockResolvedValue([tutorRow()] as any);
    vi.mocked(db.course.findUnique).mockResolvedValue({ isLeveling: true } as any);
    vi.mocked(getActiveMentorIds).mockResolvedValue(new Set(["tutor1"]));

    const result = await getCourseSlots(7);

    expect(result.tutors[0]).toMatchObject({ isMentor: true, pricing: [{ duration: 60, price: "0.00" }] });
  });

  it("no debería devolver tutores sin ningún horario libre", async () => {
    vi.mocked(db.tutorCourse.findMany).mockResolvedValue([
      tutorRow({ availabilities: [{ dayOfWeek: 2, timeSlot: 10 }] }),
    ] as any);

    expect(await getCourseSlots(7)).toEqual({ tutors: [], slots: [] });
  });
});
