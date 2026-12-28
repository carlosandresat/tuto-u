import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase } from "./helpers";

const { tutor, student } = FICTIONAL_USERS;

const createOpenSession = (overrides = {}) =>
  db.openSession.create({
    data: {
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      startsAt: bookableStart(),
      duration: 60,
      price: 0,
      capacity: 2,
      topic: "Tema de prueba",
      online: false,
      place: "Biblioteca",
      ...overrides,
    },
  });

beforeEach(resetDatabase);

describe("restricciones de las tutorías abiertas", () => {
  it.each([
    ["un cupo menor que 2", { capacity: 1 }],
    ["un precio negativo", { price: -1 }],
    ["una duración de 0", { duration: 0 }],
    ["un estado desconocido", { status: "cancelled" }],
  ])("debería rechazar %s", async (_caso, overrides) => {
    await expect(createOpenSession(overrides)).rejects.toThrow();
    expect(await db.openSession.count()).toBe(0);
  });

  it("debería admitir una sola inscripción por persona", async () => {
    const { id: openSessionId } = await createOpenSession();
    const join = () =>
      db.openSessionParticipant.create({ data: { openSessionId, studentId: student.id } });

    await join();
    await expect(join()).rejects.toThrow();
  });
});

describe("origen de un reporte", () => {
  it("debería exigir una tutoría individual o una inscripción, nunca ambas ni ninguna", async () => {
    const { id: openSessionId } = await createOpenSession();
    const participant = await db.openSessionParticipant.create({
      data: { openSessionId, studentId: student.id },
    });
    const individual = await db.individualSession.create({
      data: {
        studentId: student.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart(),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "accepted",
      },
    });
    const report = (origin: { sessionId?: number; openParticipantId?: number }) =>
      db.sessionReport.create({ data: { ...origin, reporterId: student.id, description: "x" } });

    await expect(report({})).rejects.toThrow();
    await expect(
      report({ sessionId: individual.id, openParticipantId: participant.id })
    ).rejects.toThrow();

    expect(await report({ sessionId: individual.id })).toMatchObject({ status: "open" });
    expect(await report({ openParticipantId: participant.id })).toMatchObject({ status: "open" });
  });
});
