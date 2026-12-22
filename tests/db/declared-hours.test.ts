import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { getTutorFormData } from "@/data/profile";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, student, otherStudent } = FICTIONAL_USERS;

const request = (start: Date, duration: number) =>
  requestIndividualSession({
    studentId: student.id,
    tutorId: tutor.id,
    courseId: FICTIONAL_COURSES.regular.id,
    sessionDateTime: start.toISOString(),
    duration,
    price: 5,
    place: "Biblioteca",
    online: false,
    topic: "Tema de prueba",
  });

/** Duraciones que /request y el perfil ofrecen con el tutor a esa hora. */
async function offeredDurations(start: Date) {
  const { slots } = await getCourseSlots(FICTIONAL_COURSES.regular.id);
  const profile = await getTutorFormData(tutor.username);
  const at = start.toISOString();
  return {
    course: slots.find((s) => s.start === at)?.tutors.find((t) => t.id === tutor.id)?.durations,
    profile: profile?.freeSlots.find((s) => s.start === at)?.durations,
  };
}

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
  signInAs(student);
});

// El tutor ficticio atiende de 08:00 a 20:00 y cobra 1 h y 2 h.
describe("la tutoría entera cabe en el horario declarado", () => {
  it("debería ofrecer y aceptar a las 19:00 solo la hora que queda", async () => {
    const start = bookableStart(19);

    const offered = await offeredDurations(start);
    expect(offered.course).toEqual([60]);
    expect(offered.profile).toEqual([60]);

    expect(await request(start, 120)).toEqual({
      error_message: expect.stringContaining("terminaría fuera del horario disponible"),
    });
    expect(await db.individualSession.count()).toBe(0);

    expect(await request(start, 60)).toBeUndefined();
    expect(await db.individualSession.count()).toBe(1);
  });

  it("debería unir horas seguidas y parar en la próxima sesión aceptada", async () => {
    // 11:00–13:00 abarca dos filas: la de las 11:00 y la de las 12:00.
    const start = bookableStart(11);
    expect((await offeredDurations(start)).course?.toSorted((a, b) => a - b)).toEqual([60, 120]);

    await db.individualSession.create({
      data: {
        studentId: otherStudent.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart(12),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "accepted",
      },
    });

    const offered = await offeredDurations(start);
    expect(offered.course).toEqual([60]);
    expect(offered.profile).toEqual([60]);
    expect(await request(start, 120)).toEqual({
      error_message: "El tutor ya tiene una tutoría aceptada en ese horario",
    });
    expect(await request(start, 60)).toBeUndefined();
  });
});
