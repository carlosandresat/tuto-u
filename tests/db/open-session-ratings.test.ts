import { beforeEach, describe, expect, it } from "vitest";
import { getRatedStudents, getRatedTutors, getTutorRatingSummaries } from "@/data/ratings";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";
import { DAY, HOUR, createOpenSession, createReport } from "./past-open-sessions";

const { tutor, mentor, student, otherStudent, admin } = FICTIONAL_USERS;

const createIndividual = (studentRating: number, tutorRating: number) =>
  db.individualSession.create({
    data: {
      studentId: student.id,
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      sessionDateTime: new Date(Date.now() - DAY),
      duration: 60,
      price: 5,
      online: false,
      topic: "Tema de prueba",
      status: "accepted",
      studentRating,
      tutorRating,
    },
  });

/** Promedio y cantidad del tutor, que deben coincidir en el listado y en los perfiles. */
const tutorRating = async () => {
  const summary = (await getTutorRatingSummaries([tutor.id])).get(tutor.id);
  const listed = (await getRatedTutors()).find(({ id }) => id === tutor.id);
  expect(listed && { rating: listed.rating, reviews: listed.nreviews }).toEqual(summary);
  return summary && [summary.rating, summary.reviews];
};

const studentRating = async () => {
  const listed = (await getRatedStudents()).find(({ id }) => id === student.id);
  return listed && [listed.rating, listed.nreviews];
};

beforeEach(async () => {
  await resetDatabase();
  signInAs(admin);
});

describe("promedios con las dos fuentes", () => {
  it("debería dividir todas las notas para su cantidad", async () => {
    await createIndividual(5, 5);
    await createOpenSession(-DAY, [
      { studentId: student.id, studentRating: 2, tutorRating: 2 },
      { studentId: otherStudent.id, studentRating: 2 },
      { studentId: mentor.id },
    ]);

    // Un promedio de promedios daría 3.5.
    expect(await tutorRating()).toEqual([3, 3]);
    expect(await studentRating()).toEqual([3.5, 2]);
  });

  it("debería listar a quien solo tiene notas en abiertas", async () => {
    await createOpenSession(-DAY, [{ studentId: student.id, studentRating: 4, tutorRating: 5 }]);
    expect(await tutorRating()).toEqual([4, 1]);
    expect(await studentRating()).toEqual([5, 1]);
  });

  it("debería dejar fuera las que no empezaron, las canceladas y a quien salió", async () => {
    const rated = { studentId: student.id, studentRating: 1, tutorRating: 1 };
    await createOpenSession(HOUR, [rated]);
    await createOpenSession(-DAY, [rated], { status: "canceled" });
    await createOpenSession(-DAY, [{ ...rated, status: "left" }]);
    expect(await tutorRating()).toBeUndefined();
    expect(await studentRating()).toBeUndefined();
  });

  it.each([
    ["open", [5, 1], undefined],
    ["resolved", [5, 1], undefined],
    ["dismissed", [3, 2], [1, 1]],
  ])(
    "un reporte en %s debería afectar solo a su inscripción",
    async (status, ofTutor, ofStudent) => {
      const { participantIds } = await createOpenSession(-DAY, [
        { studentId: student.id, studentRating: 1, tutorRating: 1 },
        { studentId: otherStudent.id, studentRating: 5 },
      ]);
      await createReport(participantIds[0], tutor.id, status);

      expect(await tutorRating()).toEqual(ofTutor);
      expect(await studentRating()).toEqual(ofStudent);
    }
  );

  it("debería ocultar a un tutor suspendido aunque tenga notas en abiertas", async () => {
    await createOpenSession(-DAY, [{ studentId: student.id, studentRating: 4 }]);
    await db.user.update({ where: { id: tutor.id }, data: { suspendedAt: new Date() } });
    expect(await getRatedTutors()).toEqual([]);
  });
});
