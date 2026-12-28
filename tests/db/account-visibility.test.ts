import { beforeEach, describe, expect, it } from "vitest";
import { getTutorFormData, getUserNameByUsername, getUserProfile } from "@/data/profile";
import { getPublicTutorRating, getRatedStudents, getRatedTutors } from "@/data/ratings";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";

const { tutor, student, otherStudent } = FICTIONAL_USERS;
const DAY = 24 * 60 * 60_000;

/** Una tutoría de ayer, calificada por las dos partes. */
const createRatedSession = (studentId: string, studentRating: number) =>
  db.individualSession.create({
    data: {
      studentId,
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      sessionDateTime: new Date(Date.now() - DAY),
      duration: 60,
      price: 5,
      online: false,
      topic: "Tema de prueba",
      status: "accepted",
      studentRating,
      tutorRating: 5,
    },
  });

beforeEach(async () => {
  await resetDatabase();
  signInAs(otherStudent);
});

describe("cuenta suspendida", () => {
  const suspend = (userId: string, suspendedUntil: Date | null) =>
    db.user.update({
      where: { id: userId },
      data: { suspendedAt: new Date(Date.now() - DAY), suspendedUntil },
    });

  it("debería salir del perfil y de los listados hasta que venza", async () => {
    await createRatedSession(student.id, 4);
    const visible = async () => ({
      profile: !("error" in (await getUserProfile(tutor.username))),
      name: (await getUserNameByUsername(tutor.username)) !== "Usuario no encontrado",
      form: (await getTutorFormData(tutor.username)) !== null,
      tutors: (await getRatedTutors()).length === 1,
      students: (await getRatedStudents()).length === 1,
    });
    const all = { profile: true, name: true, form: true, tutors: true, students: true };
    const none = { profile: false, name: false, form: false, tutors: false, students: false };
    expect(await visible()).toEqual(all);

    await suspend(tutor.id, null);
    await suspend(student.id, new Date(Date.now() + DAY));
    expect(await visible()).toEqual(none);

    await suspend(tutor.id, new Date(Date.now() - 1000));
    await suspend(student.id, new Date(Date.now() - 1000));
    expect(await visible()).toEqual(all);
  });
});

describe("promedio con reportes", () => {
  it("debería excluir la tutoría reportada, salvo que el reporte sea infundado", async () => {
    await createRatedSession(student.id, 5);
    const reported = await createRatedSession(otherStudent.id, 1);
    const report = await db.sessionReport.create({
      data: { sessionId: reported.id, reporterId: tutor.id, description: "x" },
    });
    const setStatus = (status: string) =>
      db.sessionReport.update({ where: { id: report.id }, data: { status } });

    expect(await getPublicTutorRating(tutor.id)).toEqual({ rating: 5, reviews: 1 });
    await setStatus("resolved");
    expect(await getPublicTutorRating(tutor.id)).toEqual({ rating: 5, reviews: 1 });
    await setStatus("dismissed");
    expect(await getPublicTutorRating(tutor.id)).toEqual({ rating: 3, reviews: 2 });
  });
});
