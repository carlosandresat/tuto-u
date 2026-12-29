import { beforeEach, describe, expect, it } from "vitest";
import { rateSession, reportSession } from "@/actions/sessions-data";
import { getOpenSessionStats, getSessionsByStatus } from "@/data/admin-stats";
import {
  HISTORY_PAGE_SIZE,
  HISTORY_RESULTS,
  getSessionHistory,
  type HistoryFilters,
} from "@/data/session-history";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";
import { createOpenSession } from "./past-open-sessions";

const { tutor, mentor, student, otherStudent, admin } = FICTIONAL_USERS;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ALL: HistoryFilters = { role: null, result: null, page: 1 };

/** Una sesión que empieza dentro de `offset` ms (negativo: ya empezó). */
const createSession = (status: string, offset: number, overrides = {}) =>
  db.individualSession.create({
    data: {
      studentId: student.id,
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      sessionDateTime: new Date(Date.now() + offset),
      duration: 60,
      price: 5,
      online: false,
      topic: `${status} ${offset}`,
      status,
      ...overrides,
    },
  });

const idsOf = async (filters: Partial<HistoryFilters> = {}) =>
  (await getSessionHistory({ ...ALL, ...filters })).items.map((item) =>
    item.kind === "open" ? `abierta ${item.openSessionId}` : item.sessionId
  );

beforeEach(resetDatabase);

describe("historial de tutorías", () => {
  it("debería repartir cada tutoría cerrada en un solo resultado y dejar fuera las abiertas", async () => {
    await createSession("accepted", 2 * DAY);
    await createSession("requested", 90 * MINUTE);
    const canceled = await createSession("canceled", DAY);
    const unanswered = await createSession("requested", 30 * MINUTE);
    const completed = await createSession("accepted", -MINUTE);
    const rejected = await createSession("rejected", -DAY);
    signInAs(student);

    expect(await idsOf()).toEqual([canceled.id, unanswered.id, completed.id, rejected.id]);
    expect(await Promise.all(HISTORY_RESULTS.map((result) => idsOf({ result })))).toEqual([
      [completed.id],
      [canceled.id],
      [rejected.id],
      [unanswered.id],
    ]);

    // El panel de admin cuenta con las mismas reglas y sin perder ninguna.
    signInAs(admin);
    const stats = await getSessionsByStatus();
    expect(Object.fromEntries(stats.map((row) => [row.status, row.sessions]))).toEqual({
      requested: 1,
      unanswered: 1,
      accepted: 1,
      completed: 1,
      rejected: 1,
      canceled: 1,
    });
  });

  it("debería mostrar solo las tutorías propias y separar los papeles", async () => {
    const asTutor = await createSession("accepted", -DAY);
    // El mismo tutor, ahora como estudiante de otro.
    const asStudent = await createSession("accepted", -2 * DAY, {
      studentId: tutor.id,
      tutorId: mentor.id,
    });
    await createSession("accepted", -DAY, { studentId: otherStudent.id, tutorId: mentor.id });
    signInAs(tutor);

    expect(await idsOf()).toEqual([asTutor.id, asStudent.id]);
    expect(await idsOf({ role: "tutor" })).toEqual([asTutor.id]);
    expect(await idsOf({ role: "student" })).toEqual([asStudent.id]);
  });

  it("debería paginar sin repetir ni perder tutorías que empiezan a la misma hora", async () => {
    const sessionDateTime = new Date(Date.now() - DAY);
    const created: number[] = [];
    for (let i = 0; i < HISTORY_PAGE_SIZE + 2; i++) {
      created.push((await createSession("accepted", 0, { sessionDateTime })).id);
    }
    signInAs(student);

    const first = await idsOf({ page: 1 });
    const second = await idsOf({ page: 2 });

    expect([first.length, second.length]).toEqual([HISTORY_PAGE_SIZE, 2]);
    expect([...first, ...second]).toEqual(created.reverse());
  });
});

describe("tutorías abiertas en el historial", () => {
  const JOINED = [{ studentId: student.id }, { studentId: otherStudent.id }];

  it("debería mezclarlas por fecha y paginar sin repetir ni perder ninguna", async () => {
    const expected: (string | number)[] = [];
    // Cada fecha tiene una de cada tipo: la mezcla y los empates se prueban a la vez.
    for (let day = 1; day <= HISTORY_PAGE_SIZE + 2; day++) {
      const sessionDateTime = new Date(Date.now() - day * DAY);
      expected.push((await createSession("accepted", 0, { sessionDateTime })).id);
      const open = await createOpenSession(0, JOINED, { startsAt: sessionDateTime });
      expected.push(`abierta ${open.id}`);
    }
    signInAs(student);

    const pages = [await idsOf({ page: 1 }), await idsOf({ page: 2 }), await idsOf({ page: 3 })];

    expect(pages.map((ids) => ids.length)).toEqual([HISTORY_PAGE_SIZE, HISTORY_PAGE_SIZE, 4]);
    expect(pages.flat()).toEqual(expected);
    expect(await getSessionHistory({ ...ALL, page: 99 })).toMatchObject({ page: 3, totalPages: 3 });
  });

  it("debería aplicar los mismos filtros y decir «empty» si nadie se unió", async () => {
    await createOpenSession(DAY, JOINED); // Por realizarse.
    const canceled = await createOpenSession(DAY, JOINED, { status: "canceled" });
    const held = await createOpenSession(-DAY, JOINED);
    const empty = await createOpenSession(-2 * DAY, [{ studentId: student.id, status: "left" }]);
    const taughtByStudent = await createOpenSession(-3 * DAY, [{ studentId: tutor.id }], {
      tutorId: student.id,
    });
    const [canceledId, heldId, emptyId, otherId] = [canceled, held, empty, taughtByStudent].map(
      ({ id }) => `abierta ${id}`
    );

    signInAs(tutor);
    expect(await idsOf()).toEqual([canceledId, heldId, emptyId, otherId]);
    expect(await idsOf({ role: "tutor" })).toEqual([canceledId, heldId, emptyId]);
    expect(await idsOf({ role: "student" })).toEqual([otherId]);
    expect(await Promise.all(HISTORY_RESULTS.map((result) => idsOf({ result })))).toEqual([
      [heldId, otherId],
      [canceledId],
      [],
      [],
    ]);
    const { items } = await getSessionHistory({ ...ALL, role: "tutor" });
    expect(items.map((item) => [item.result, "attendees" in item && item.attendees.length])).toEqual(
      [
        ["canceled", 2],
        ["completed", 2],
        ["empty", 0],
      ]
    );

    // Quien salió no la ve.
    signInAs(student);
    expect(await idsOf({ role: "student" })).toEqual([canceledId, heldId]);

    // El panel de admin cuenta la realizada y sus inscritos, no la vacía.
    signInAs(admin);
    expect(await getOpenSessionStats()).toEqual({ held: 2, participants: 3, canceled: 1 });
  });

  it("no debería darle a un inscrito nada de los demás ni contactos", async () => {
    await createOpenSession(-DAY, JOINED);
    signInAs(student);
    const seen = JSON.stringify(await getSessionHistory(ALL));
    expect(seen).toContain("Tutor Ficticio");
    for (const secret of [otherStudent.firstname, otherStudent.id, tutor.email, "Biblioteca"]) {
      expect(seen).not.toContain(secret);
    }
  });
});

describe("plazo de 30 días para calificar y reportar", () => {
  it("debería guardar dentro del plazo y no tocar la fila después", async () => {
    const inside = await createSession("accepted", -30 * DAY + MINUTE);
    const outside = await createSession("accepted", -30 * DAY - MINUTE);
    signInAs(student);

    const { items } = await getSessionHistory(ALL);
    expect(items).toMatchObject([
      { sessionId: inside.id, feedback: { canRate: true, canReport: true } },
      { sessionId: outside.id, feedback: { canRate: false, canReport: false } },
    ]);

    const windowError = {
      error: "Solo puedes calificar o reportar una tutoría durante los 30 días siguientes.",
    };
    expect(await rateSession(outside.id, 5, undefined)).toEqual(windowError);
    expect(await reportSession(outside.id, "Fuera de plazo")).toEqual(windowError);
    expect(await reportSession(inside.id, "Dentro del plazo")).toHaveProperty("success");

    const rows = await db.individualSession.findMany({ orderBy: { id: "asc" } });
    expect(rows.map((row) => (row.studentRating === null ? null : Number(row.studentRating)))).toEqual([0, null]);
    expect(await db.sessionReport.count()).toBe(1);
    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      sessionId: inside.id,
      feedback: { reported: true, ownRating: null, canRate: false, canReport: false },
    });
  });
});
