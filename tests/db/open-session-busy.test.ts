import { beforeEach, describe, expect, it } from "vitest";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { acceptSession } from "@/actions/sessions-data";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, mentor, student } = FICTIONAL_USERS;
const courseId = FICTIONAL_COURSES.regular.id;

/** Una abierta del tutor, de 10:00 a 12:00 de Ecuador. */
const createOpenSession = (status: "published" | "canceled") =>
  db.openSession.create({
    data: {
      tutorId: tutor.id,
      courseId,
      startsAt: bookableStart(10),
      duration: 120,
      price: 3,
      capacity: 5,
      topic: "Repaso",
      online: false,
      place: "Biblioteca",
      status,
    },
  });

const request = (hour: number, tutorId = tutor.id) =>
  requestIndividualSession({
    studentId: student.id,
    tutorId,
    courseId,
    sessionDateTime: bookableStart(hour).toISOString(),
    duration: 60,
    price: 5,
    place: "Biblioteca",
    online: false,
    topic: "Tema de prueba",
  });

/** Tutores que se ofrecen a esa hora. */
const offeredAt = async (hour: number) => {
  const { slots } = await getCourseSlots(courseId);
  const slot = slots.find(({ start }) => start === bookableStart(hour).toISOString());
  return slot?.tutors.map(({ id }) => id).sort() ?? [];
};

beforeEach(resetDatabase);

describe("una tutoría abierta ocupa la hora del tutor", () => {
  it("no debería ofrecer ni dejar solicitar esa hora, solo a ese tutor", async () => {
    await createOpenSession("published");
    signInAs(student);

    expect(await offeredAt(10)).toEqual([mentor.id]);
    expect(await offeredAt(11)).toEqual([mentor.id]);
    expect(await offeredAt(12)).toEqual([mentor.id, tutor.id].sort());

    expect(await request(11)).toHaveProperty("error_message");
    expect(await db.individualSession.count()).toBe(0);

    await request(11, mentor.id);
    await request(12);
    expect(await db.individualSession.count()).toBe(2);
  });

  it("no debería dejar aceptar una solicitud anterior que se cruza", async () => {
    signInAs(student);
    await request(11);
    const { id } = await db.individualSession.findFirstOrThrow();
    await createOpenSession("published");
    signInAs(tutor);

    expect(await acceptSession(id, { place: "Biblioteca" })).toHaveProperty("error");
    expect(await db.individualSession.count({ where: { status: "accepted" } })).toBe(0);
  });

  it("debería liberar la hora si se canceló", async () => {
    await createOpenSession("canceled");
    signInAs(student);

    expect(await offeredAt(10)).toEqual([mentor.id, tutor.id].sort());
    await request(10);
    expect(await db.individualSession.count()).toBe(1);
  });
});
