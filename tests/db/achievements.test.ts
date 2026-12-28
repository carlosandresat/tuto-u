import { beforeEach, describe, expect, it } from "vitest";
import { getAllAchievementsWithProgress } from "@/actions/achievements-data";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";
import { DAY, HOUR, MINUTE, createOpenSession, createReport } from "./past-open-sessions";

const { tutor, student, otherStudent } = FICTIONAL_USERS;
const JOINED = [{ studentId: student.id }, { studentId: otherStudent.id }];

const createIndividual = () =>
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
    },
  });

/** Tutorías que suman para la persona: [como estudiante, como tutor]. */
const completedBy = async (user: { id: string }) => {
  signInAs(user);
  const { stats } = await getAllAchievementsWithProgress();
  return [stats.completedStudentSessions, stats.completedTutorSessions];
};

beforeEach(resetDatabase);

describe("tutorías que cuentan para los logros", () => {
  it("una abierta debería contar 1 para el tutor y 1 para cada inscrito", async () => {
    await createIndividual();
    await createOpenSession(-DAY, JOINED);
    expect(await completedBy(tutor)).toEqual([0, 2]);
    expect(await completedBy(student)).toEqual([2, 0]);
    expect(await completedBy(otherStudent)).toEqual([1, 0]);
  });

  it("no debería contar las que no terminaron, las canceladas, las vacías ni a quien salió", async () => {
    await createOpenSession(-HOUR + MINUTE, JOINED);
    await createOpenSession(-DAY, JOINED, { status: "canceled" });
    await createOpenSession(-DAY);
    await createOpenSession(-DAY, [{ studentId: student.id, status: "left" }]);
    expect(await completedBy(tutor)).toEqual([0, 0]);
    expect(await completedBy(student)).toEqual([0, 0]);
  });

  it.each([
    ["open", 0],
    ["resolved", 0],
    ["dismissed", 1],
  ])("una individual con un reporte en %s debería contar %i", async (status, count) => {
    const { id } = await createIndividual();
    await db.sessionReport.create({
      data: { sessionId: id, reporterId: student.id, description: "Motivo", status },
    });
    expect(await completedBy(tutor)).toEqual([0, count]);
    expect(await completedBy(student)).toEqual([count, 0]);
  });

  it("un reporte en una abierta debería quitarla a esa persona, y al tutor solo si no queda otra", async () => {
    const { participantIds } = await createOpenSession(-DAY, JOINED);
    await createReport(participantIds[0], student.id);
    expect(await completedBy(student)).toEqual([0, 0]);
    expect(await completedBy(otherStudent)).toEqual([1, 0]);
    expect(await completedBy(tutor)).toEqual([0, 1]);

    await createReport(participantIds[1], tutor.id, "resolved");
    expect(await completedBy(tutor)).toEqual([0, 0]);
  });

  it("debería otorgar el logro sumando las dos fuentes y no quitarlo por un reporte posterior", async () => {
    await db.achievement.create({
      data: {
        id: ACHIEVEMENT_IDS.TUTOR_BRONZE,
        name: "Tutor de Bronce",
        description: "Logro de prueba",
        tier: "bronze",
        imageUrl: "prueba.png",
        isInverted: false,
      },
    });
    for (let i = 0; i < 3; i++) await createIndividual();
    await createOpenSession(-DAY, JOINED);
    const last = await createOpenSession(-2 * DAY, [{ studentId: student.id }]);
    const ownsBronze = async () => {
      signInAs(tutor);
      const { achievements } = await getAllAchievementsWithProgress();
      return achievements.find(({ id }) => id === ACHIEVEMENT_IDS.TUTOR_BRONZE);
    };

    expect(await ownsBronze()).toMatchObject({ isOwned: true, progress: { current: 5 } });
    await createReport(last.participantIds[0], student.id);
    expect(await ownsBronze()).toMatchObject({ isOwned: true, progress: { current: 4 } });
  });
});
