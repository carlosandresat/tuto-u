import { beforeEach, describe, expect, it } from "vitest";
import { closeReport } from "@/actions/reports";
import { getPublicTutorRating, getRatedStudents } from "@/data/ratings";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";

const { admin, tutor, student } = FICTIONAL_USERS;
const AUTOMATIC = "REPORTED SESSION";

/** Una tutoría de ayer que el estudiante reportó. */
const createReportedSession = async (ratings: {
  studentRating: number;
  studentComment: string | null;
  tutorRating: number;
  tutorComment: string | null;
}) => {
  const session = await db.individualSession.create({
    data: {
      studentId: student.id,
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      sessionDateTime: new Date(Date.now() - 24 * 60 * 60_000),
      duration: 60,
      price: 5,
      online: false,
      topic: "Tema de prueba",
      status: "accepted",
      ...ratings,
    },
  });
  const report = await db.sessionReport.create({
    data: { sessionId: session.id, reporterId: student.id, description: "x" },
  });
  return { sessionId: session.id, reportId: report.id };
};

const readRatings = async (id: number) => {
  const row = await db.individualSession.findUniqueOrThrow({ where: { id } });
  return [row.studentRating?.toNumber() ?? null, row.studentComment, row.tutorRating?.toNumber() ?? null, row.tutorComment];
};

const close = (reportId: number, status: "resolved" | "dismissed") =>
  closeReport({ reportId, status, notes: "" });

beforeEach(async () => {
  await resetDatabase();
  signInAs(admin);
});

describe("cerrar un reporte", () => {
  it("debería anular el 0 de quien reportó y contar la nota de la otra parte si es infundado", async () => {
    const { sessionId, reportId } = await createReportedSession({
      studentRating: 0,
      studentComment: AUTOMATIC,
      tutorRating: 4,
      tutorComment: "Bien",
    });
    expect(await getRatedStudents()).toEqual([]);

    expect(await close(reportId, "dismissed")).toHaveProperty("success");

    expect(await readRatings(sessionId)).toEqual([null, null, 4, "Bien"]);
    expect(await getPublicTutorRating(tutor.id)).toBeNull();
    expect(await getRatedStudents()).toMatchObject([{ id: student.id, rating: 4, nreviews: 1 }]);
  });

  it("no debería tocar el 0 automático de la otra parte, que también reportó", async () => {
    const { sessionId, reportId } = await createReportedSession({
      studentRating: 0,
      studentComment: AUTOMATIC,
      tutorRating: 0,
      tutorComment: AUTOMATIC,
    });
    await db.sessionReport.create({
      data: { sessionId, reporterId: tutor.id, description: "y" },
    });

    await close(reportId, "dismissed");

    expect(await readRatings(sessionId)).toEqual([null, null, 0, AUTOMATIC]);
    // El otro reporte sigue abierto: la tutoría aún no cuenta.
    expect(await getRatedStudents()).toEqual([]);
  });

  it.each([
    ["una nota que sí puso", 2, "Llegó tarde"],
    ["un 0 que sí puso", 0, "Muy mal"],
  ])("debería conservar %s antes de reportar", async (_caso, studentRating, studentComment) => {
    const { sessionId, reportId } = await createReportedSession({
      studentRating,
      studentComment,
      tutorRating: 5,
      tutorComment: null,
    });

    await close(reportId, "dismissed");

    expect(await readRatings(sessionId)).toEqual([studentRating, studentComment, 5, null]);
    expect(await getPublicTutorRating(tutor.id)).toEqual({ rating: studentRating, reviews: 1 });
  });

  it("debería dejar el 0 y seguir sin contar si es válido", async () => {
    const { sessionId, reportId } = await createReportedSession({
      studentRating: 0,
      studentComment: AUTOMATIC,
      tutorRating: 4,
      tutorComment: null,
    });

    await close(reportId, "resolved");

    expect(await readRatings(sessionId)).toEqual([0, AUTOMATIC, 4, null]);
    expect(await getRatedStudents()).toEqual([]);
  });

  it("debería aceptar solo uno de dos cierres simultáneos", async () => {
    const { reportId } = await createReportedSession({
      studentRating: 0,
      studentComment: AUTOMATIC,
      tutorRating: 4,
      tutorComment: null,
    });

    const results = await Promise.all([close(reportId, "resolved"), close(reportId, "dismissed")]);

    expect(results.filter((result) => "success" in result)).toHaveLength(1);
    const report = await db.sessionReport.findUniqueOrThrow({ where: { id: reportId } });
    expect(report.status).toBe("success" in results[0] ? "resolved" : "dismissed");
    expect(report.resolvedById).toBe(admin.id);
    expect(report.resolvedAt).not.toBeNull();
  });
});
