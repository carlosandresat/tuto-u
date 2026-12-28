import { beforeEach, describe, expect, it, vi } from "vitest";
import { cancelSession, rateSession, reportSession } from "@/actions/sessions-data";
import { getPendingRatings, getStudentSessions, getTutorSessions } from "@/data/sessions";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";

const { tutor, student } = FICTIONAL_USERS;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ROUNDS = [1, 2, 3];

const createSession = (offset: number, overrides = {}) =>
  db.individualSession.create({
    data: {
      studentId: student.id,
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      sessionDateTime: new Date(Date.now() + offset),
      duration: 60,
      price: 5,
      online: false,
      topic: "Tema de prueba",
      status: "accepted",
      ...overrides,
    },
  });

const readRating = async (id: number) => {
  const row = await db.individualSession.findUniqueOrThrow({ where: { id } });
  return [row.studentRating === null ? null : Number(row.studentRating), row.studentComment];
};

/**
 * Retiene la fila de la sesión en otra conexión, lanza las llamadas a la vez y la
 * suelta cuando todas esperan por ella: el cruce ocurre siempre, no según la suerte.
 */
async function runTogetherOnRow<T>(sessionId: number, calls: (() => Promise<T>)[]): Promise<T[]> {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let markHeld = () => {};
  const held = new Promise<void>((resolve) => (markHeld = resolve));
  const holder = db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM individual_sessions WHERE id = ${sessionId} FOR UPDATE`;
    markHeld();
    await released;
  });
  await Promise.race([held, holder]);

  const results = Promise.all(calls.map((call) => call()));
  try {
    await vi.waitFor(
      async () => {
        const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
          SELECT count(DISTINCT pid)::int AS waiting FROM pg_locks WHERE NOT granted`;
        expect(waiting, "conexiones esperando la fila").toBe(calls.length);
      },
      { timeout: 4_000, interval: 25 }
    );
  } finally {
    release();
    await Promise.allSettled([holder, results]);
  }
  return results;
}

beforeEach(resetDatabase);

describe("reportar una tutoría", () => {
  it.each([
    ["sin nota previa", {}, [0, "REPORTED SESSION"]],
    ["con nota previa", { studentRating: 4.5, studentComment: "Muy claro" }, [4.5, "Muy claro"]],
  ])("debería guardar un solo reporte ante envíos simultáneos %s", async (_caso, rating, expected) => {
    for (const _ronda of ROUNDS) {
      const { id } = await createSession(-2 * HOUR, rating);
      signInAs(student);
      const report = () => reportSession(id, "No se presentó");

      const results = await runTogetherOnRow(id, [report, report, report]);

      expect(await db.sessionReport.count({ where: { sessionId: id } })).toBe(1);
      expect(results.filter((result) => "success" in result)).toHaveLength(1);
      expect(results.filter((result) => "error" in result)).toEqual(
        Array(2).fill({ error: "Ya reportaste esta sesión." })
      );
      expect(await readRating(id)).toEqual(expected);
    }
  });

  it("debería admitir un reporte de cada parte", async () => {
    const { id } = await createSession(-2 * HOUR);

    signInAs(student);
    expect(await reportSession(id, "No se presentó")).toHaveProperty("success");
    signInAs(tutor);
    expect(await reportSession(id, "Llegó tarde")).toHaveProperty("success");

    expect(await db.sessionReport.count({ where: { sessionId: id } })).toBe(2);
  });

  it("debería dejar una nota coherente si se califica y se reporta a la vez", async () => {
    for (const _ronda of ROUNDS) {
      const { id } = await createSession(-2 * HOUR);
      signInAs(student);

      const [rated, reported] = await runTogetherOnRow(id, [
        () => rateSession(id, 4, "Bien"),
        () => reportSession(id, "Algo pasó"),
      ]);

      expect(reported).toHaveProperty("success");
      expect(await readRating(id)).toEqual(
        "success" in rated ? [4, "Bien"] : [0, "REPORTED SESSION"]
      );
    }
  });
});

describe("calificar después de reportar", () => {
  it("no debería permitirlo ni ofrecerlo, aunque el reporte resulte infundado", async () => {
    const { id } = await createSession(-2 * HOUR);
    signInAs(student);
    expect((await getPendingRatings()).map((row) => row.sessionId)).toEqual([id]);

    await reportSession(id, "Algo pasó");
    // Lo que hace un admin al declararlo infundado: anula el 0 automático.
    await db.sessionReport.updateMany({ data: { status: "dismissed" } });
    await db.individualSession.update({
      where: { id },
      data: { studentRating: null, studentComment: null },
    });

    expect(await getPendingRatings()).toEqual([]);
    expect(await rateSession(id, 5, undefined)).toEqual({
      error: "Reportaste esta tutoría, así que ya no puedes calificarla.",
    });
    expect(await reportSession(id, "Otra vez")).toEqual({ error: "Ya reportaste esta sesión." });
    expect(await readRating(id)).toEqual([null, null]);
    expect((await getStudentSessions())[0]).toMatchObject({ rate: null, reported: true });

    // La otra parte no reportó: todavía puede calificar.
    signInAs(tutor);
    expect((await getPendingRatings()).map((row) => row.sessionId)).toEqual([id]);
    expect((await getTutorSessions())[0]).toMatchObject({ reported: false });
    expect(await rateSession(id, 5, undefined)).toHaveProperty("success");
  });
});

describe("tutoría en curso", () => {
  it("debería dejar reportar, pero no calificar", async () => {
    const { id } = await createSession(-30 * MINUTE);
    signInAs(student);

    expect(await rateSession(id, 5, undefined)).toEqual({
      error: "Podrás calificar la tutoría cuando termine.",
    });
    expect(await readRating(id)).toEqual([null, null]);
    expect(await reportSession(id, "No se presentó")).toHaveProperty("success");
  });
});

describe("motivo de la cancelación", () => {
  it("debería guardarse y verlo las dos personas, sin mover la tarjeta de sitio", async () => {
    const first = await createSession(24 * HOUR);
    const second = await createSession(48 * HOUR);
    signInAs(student);

    expect(await cancelSession(first.id, "  Tengo examen ")).toHaveProperty("success");

    const expected = [
      [first.id, "canceled", "Tengo examen"],
      [second.id, "accepted", null],
    ];
    const summary = (rows: { sessionId: number; status: string; cancelReason: string | null }[]) =>
      rows.map((row) => [row.sessionId, row.status, row.cancelReason]);
    expect(summary(await getStudentSessions())).toEqual(expected);
    signInAs(tutor);
    expect(summary(await getTutorSessions())).toEqual(expected);
  });
});
