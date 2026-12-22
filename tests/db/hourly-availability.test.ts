import fs from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { updateUserAvailability } from "@/actions/user-configuration";
import { appSlotToUtcSlot, getAppDayOfWeek, type WeeklySlot } from "@/lib/app-time";
import { isOfferedAvailabilitySlot } from "@/lib/booking-rules";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, mentor, student } = FICTIONAL_USERS;

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
});

describe("migración a disponibilidad por horas", () => {
  const MIGRATION = "prisma/migrations/20261225000000_hourly_tutor_availability/migration.sql";

  const toWeekHour = ({ dayOfWeek, timeSlot }: WeeklySlot) => dayOfWeek * 24 + timeSlot;
  const fromWeekHour = (hour: number) => ({ dayOfWeek: Math.floor(hour / 24), timeSlot: hour % 24 });
  const sorted = (hours: number[]) => Array.from(new Set(hours)).sort((a, b) => a - b);

  /** Horas de la semana UTC que cubrían las filas con la regla anterior, de 2 h. */
  const oldCoverage = (rows: WeeklySlot[]) =>
    sorted(rows.map(toWeekHour).flatMap((hour) => [hour, (hour + 1) % 168]));

  /** Deja solo estas filas, aplica la migración y devuelve las horas del tutor. */
  const migrate = async (rows: WeeklySlot[], tutorId = tutor.id) => {
    await db.tutorAvailability.deleteMany({ where: { tutorId } });
    await db.tutorAvailability.createMany({ data: rows.map((row) => ({ tutorId, ...row })) });
    await db.$executeRawUnsafe(await fs.readFile(MIGRATION, "utf8"));
    const migrated = await db.tutorAvailability.findMany({ where: { tutorId } });
    // Sin repetidas: tantas filas como horas distintas.
    expect(sorted(migrated.map(toWeekHour))).toHaveLength(migrated.length);
    return sorted(migrated.map(toWeekHour)).map(fromWeekHour);
  };

  const app = (dayOfWeek: number, timeSlot: number) => appSlotToUtcSlot({ dayOfWeek, timeSlot });

  it.each<[string, WeeklySlot[], WeeklySlot[]]>([
    [
      "un bloque normal",
      [{ dayOfWeek: 1, timeSlot: 15 }],
      [{ dayOfWeek: 1, timeSlot: 15 }, { dayOfWeek: 1, timeSlot: 16 }],
    ],
    [
      "dos bloques seguidos",
      [{ dayOfWeek: 1, timeSlot: 15 }, { dayOfWeek: 1, timeSlot: 17 }],
      [15, 16, 17, 18].map((timeSlot) => ({ dayOfWeek: 1, timeSlot })),
    ],
    [
      "el bloque de las 22:00 en Ecuador",
      [app(1, 22)],
      [{ dayOfWeek: 2, timeSlot: 3 }, { dayOfWeek: 2, timeSlot: 4 }],
    ],
    [
      "un bloque que cruza la medianoche UTC",
      [{ dayOfWeek: 1, timeSlot: 23 }],
      [{ dayOfWeek: 1, timeSlot: 23 }, { dayOfWeek: 2, timeSlot: 0 }],
    ],
    [
      "un bloque que cruza de sábado a domingo UTC",
      [{ dayOfWeek: 6, timeSlot: 23 }],
      [{ dayOfWeek: 0, timeSlot: 0 }, { dayOfWeek: 6, timeSlot: 23 }],
    ],
    // Filas antiguas que se solapan: la segunda hora ya existe.
    [
      "dos bloques solapados",
      [{ dayOfWeek: 1, timeSlot: 15 }, { dayOfWeek: 1, timeSlot: 16 }],
      [15, 16, 17].map((timeSlot) => ({ dayOfWeek: 1, timeSlot })),
    ],
    // 23:00 en Ecuador: su segunda hora sería la medianoche, que la app no ofrece.
    ["un bloque que se sale del horario", [app(1, 23)], [app(1, 23)]],
  ])("debería convertir %s en sus horas", async (_caso, before, after) => {
    expect(await migrate(before)).toEqual(after);
  });

  it("debería cubrir lo mismo que antes para toda la semana, sin mezclar tutores", async () => {
    const blocks = [0, 1, 2, 3, 4, 5, 6].flatMap((day) =>
      [8, 10, 12, 14, 16, 18, 20, 22].map((hour) => app(day, hour))
    );
    // Uno de cada tres bloques: hay sueltos, y cruzan todas las medianoches UTC.
    for (const rows of [0, 1, 2].map((rest) => blocks.filter((_, i) => i % 3 === rest))) {
      expect((await migrate(rows)).map(toWeekHour)).toEqual(oldCoverage(rows));
    }

    await db.tutorAvailability.deleteMany({ where: { tutorId: mentor.id } });
    const all = await migrate(blocks);
    expect(all.map(toWeekHour)).toEqual(oldCoverage(blocks));
    expect(all).toHaveLength(112);
    expect(all.every(isOfferedAvailabilitySlot)).toBe(true);
    expect(await db.tutorAvailability.count({ where: { tutorId: mentor.id } })).toBe(0);
  });
});

describe("declarar una sola hora", () => {
  it("debería guardar de 19:00 a 20:00 y aceptar una solicitud solo a las 19:00", async () => {
    const start = bookableStart(19);
    signInAs(tutor);
    expect(
      await updateUserAvailability([
        appSlotToUtcSlot({ dayOfWeek: getAppDayOfWeek(start), timeSlot: 19 }),
      ])
    ).toEqual({ success: "Horario actualizado" });
    expect(await db.tutorAvailability.count({ where: { tutorId: tutor.id } })).toBe(1);

    signInAs(student);
    const { slots } = await getCourseSlots(FICTIONAL_COURSES.regular.id);
    const offered = slots
      // Solo esta semana: la misma hora vuelve a ofrecerse 7 días después.
      .filter((slot) => Math.abs(Date.parse(slot.start) - start.getTime()) < 24 * 3_600_000)
      .flatMap((slot) =>
        slot.tutors.filter((t) => t.id === tutor.id).map((t) => [slot.start, t.durations])
      );
    expect(offered).toEqual([[start.toISOString(), [60]]]);

    const request = (hour: number, duration: number) =>
      requestIndividualSession({
        studentId: student.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart(hour).toISOString(),
        duration,
        price: 5,
        place: "Biblioteca",
        online: false,
        topic: "Tema de prueba",
      });

    expect(await request(18, 60)).toEqual({
      error_message: "El tutor no tiene disponibilidad en el horario elegido",
    });
    expect(await request(19, 120)).toEqual({
      error_message: expect.stringContaining("terminaría fuera del horario disponible"),
    });
    expect(await db.individualSession.count()).toBe(0);
    expect(await request(19, 60)).toBeUndefined();
    expect(await db.individualSession.count()).toBe(1);
  });
});
