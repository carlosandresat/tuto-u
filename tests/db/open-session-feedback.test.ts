import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateOpenSession, reportOpenSession } from "@/actions/open-session-feedback";
import { getReports } from "@/data/admin-reports";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import { db } from "@/lib/db";
import { notifyAdminsOfNewReport } from "@/lib/report-mail";
import { FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";
import {
  DAY,
  HOUR,
  MINUTE,
  createOpenSession,
  createReport,
  runTogetherOnParticipant,
} from "./past-open-sessions";

vi.mock("@/lib/report-mail", () => ({ notifyAdminsOfNewReport: vi.fn() }));

const { tutor, mentor, student, otherStudent, admin } = FICTIONAL_USERS;
const JOINED = [{ studentId: student.id }, { studentId: otherStudent.id }];
const WINDOW_ERROR = {
  error: "Solo puedes calificar o reportar una tutoría durante los 30 días siguientes.",
};

const readRatings = async (id: number) => {
  const row = await db.openSessionParticipant.findUniqueOrThrow({ where: { id } });
  const rating = (value: unknown) => (value === null ? null : Number(value));
  return {
    student: [rating(row.studentRating), row.studentComment],
    tutor: [rating(row.tutorRating), row.tutorComment],
  };
};

beforeEach(async () => {
  await resetDatabase();
  vi.mocked(notifyAdminsOfNewReport).mockReset().mockResolvedValue({ ok: true });
  await db.achievement.create({
    data: {
      id: ACHIEVEMENT_IDS.FIRST_RATING,
      name: "Primera calificación",
      description: "Logro de prueba",
      tier: "unique",
      imageUrl: "prueba.png",
      isInverted: false,
    },
  });
});

describe("calificar una inscripción", () => {
  it("debería guardar cada nota en su lado, sin tocar las demás inscripciones", async () => {
    const { participantIds } = await createOpenSession(-2 * HOUR, JOINED);
    const [own, other] = participantIds;

    signInAs(student);
    expect(await rateOpenSession(own, 4.5, "Muy claro")).toHaveProperty("success");
    signInAs(tutor);
    expect(await rateOpenSession(own, 3, undefined)).toHaveProperty("success");

    expect(await readRatings(own)).toEqual({ student: [4.5, "Muy claro"], tutor: [3, null] });
    expect(await readRatings(other)).toEqual({ student: [null, null], tutor: [null, null] });
    expect(await db.userAchievement.count()).toBe(2);
  });

  it("debería guardar una sola nota ante envíos simultáneos", async () => {
    const { participantIds } = await createOpenSession(-2 * HOUR, JOINED);
    signInAs(student);

    const results = await runTogetherOnParticipant(
      participantIds[0],
      [1, 2, 3].map((rate) => () => rateOpenSession(participantIds[0], rate, `Nota ${rate}`))
    );

    expect(results.filter((result) => "success" in result)).toHaveLength(1);
    const saved = results.findIndex((result) => "success" in result) + 1;
    expect((await readRatings(participantIds[0])).student).toEqual([saved, `Nota ${saved}`]);
    expect(results).toContainEqual({ error: "Ya calificaste esta tutoría." });
  });

  it("debería abrir al terminar y cerrar a los 30 días", async () => {
    const ongoing = await createOpenSession(-HOUR + MINUTE, JOINED);
    const inside = await createOpenSession(-30 * DAY + MINUTE, JOINED);
    const outside = await createOpenSession(-30 * DAY - MINUTE, JOINED);
    signInAs(student);

    expect(await rateOpenSession(ongoing.participantIds[0], 5, undefined)).toEqual({
      error: "Podrás calificar cuando la tutoría termine.",
    });
    expect(await rateOpenSession(outside.participantIds[0], 5, undefined)).toEqual(WINDOW_ERROR);
    expect(await rateOpenSession(inside.participantIds[0], 5, undefined)).toHaveProperty("success");
  });

  it.each(["open", "resolved", "dismissed"])(
    "no debería admitir la nota de quien ya reportó, con el reporte en %s",
    async (status) => {
      const { participantIds } = await createOpenSession(-2 * HOUR, JOINED);
      await createReport(participantIds[0], student.id, status);

      signInAs(student);
      expect(await rateOpenSession(participantIds[0], 5, undefined)).toHaveProperty("error");
      // El reporte del estudiante no le quita su turno al tutor.
      signInAs(tutor);
      expect(await rateOpenSession(participantIds[0], 5, undefined)).toHaveProperty("success");
    }
  );
});

describe("reportar una inscripción", () => {
  it("debería guardar un solo reporte ante envíos simultáneos y conservar la nota", async () => {
    const { participantIds } = await createOpenSession(-2 * HOUR, [
      { studentId: student.id, studentRating: 4, studentComment: "Bien" },
    ]);
    const [id] = participantIds;
    signInAs(student);
    const report = () => reportOpenSession(id, "  No se presentó  ");

    const results = await runTogetherOnParticipant(id, [report, report, report]);

    expect(results.filter((result) => "success" in result)).toHaveLength(1);
    expect(results).toContainEqual({ error: "Ya reportaste esta tutoría." });
    expect(await db.sessionReport.findMany()).toEqual([
      expect.objectContaining({
        openParticipantId: id,
        sessionId: null,
        reporterId: student.id,
        description: "No se presentó",
        status: "open",
      }),
    ]);
    expect((await readRatings(id)).student).toEqual([4, "Bien"]);
    expect(notifyAdminsOfNewReport).toHaveBeenCalledTimes(1);
  });

  it("no debería dejar una nota de 0 a quien no había calificado", async () => {
    const { participantIds } = await createOpenSession(-2 * HOUR, JOINED);
    signInAs(student);
    await reportOpenSession(participantIds[0], "No se presentó");
    expect((await readRatings(participantIds[0])).student).toEqual([null, null]);
  });

  it("debería abrir al empezar y cerrar a los 30 días", async () => {
    const future = await createOpenSession(MINUTE, JOINED);
    const ongoing = await createOpenSession(-MINUTE, JOINED);
    const outside = await createOpenSession(-30 * DAY - MINUTE, JOINED);
    signInAs(student);

    expect(await reportOpenSession(future.participantIds[0], "Motivo")).toEqual({
      error: "Podrás reportar cuando la tutoría empiece.",
    });
    expect(await reportOpenSession(outside.participantIds[0], "Motivo")).toEqual(WINDOW_ERROR);
    expect(await reportOpenSession(ongoing.participantIds[0], "Motivo")).toHaveProperty("success");
  });

  it("debería mostrar al admin quién reportó y a quién, desde los dos lados", async () => {
    const { id, participantIds } = await createOpenSession(-2 * HOUR, JOINED);
    signInAs(student);
    await reportOpenSession(participantIds[0], "Del estudiante");
    signInAs(tutor);
    await reportOpenSession(participantIds[1], "Del tutor");

    signInAs(admin);
    const reports = await getReports();

    const base = { isOpenSession: true, sessionId: id };
    expect(reports).toHaveLength(2);
    expect(reports.find((report) => report.description === "Del estudiante")).toMatchObject({
      ...base,
      reporterEmail: student.email,
      counterpartEmail: tutor.email,
    });
    expect(reports.find((report) => report.description === "Del tutor")).toMatchObject({
      ...base,
      reporterEmail: tutor.email,
      counterpartEmail: otherStudent.email,
    });
  });

  it("debería guardar el reporte aunque falle el aviso a los administradores", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(notifyAdminsOfNewReport).mockResolvedValue({ ok: false, error: "caído" });
    const { participantIds } = await createOpenSession(-2 * HOUR, JOINED);
    signInAs(student);
    expect(await reportOpenSession(participantIds[0], "Motivo")).toHaveProperty("success");
    expect(await db.sessionReport.count()).toBe(1);
  });
});

describe("permisos", () => {
  const NOT_FOUND = { error: "No encontramos esa inscripción entre tus tutorías." };
  const tryBoth = async (user: { id: string }, participantId: number) => {
    signInAs(user);
    return [
      await rateOpenSession(participantId, 1, undefined),
      await reportOpenSession(participantId, "Motivo"),
    ];
  };

  it("no debería aceptar a quien no es parte de esa inscripción", async () => {
    const { participantIds } = await createOpenSession(-2 * HOUR, JOINED);
    // Otro inscrito de la misma tutoría, otro tutor y una inscripción que no existe.
    expect(await tryBoth(otherStudent, participantIds[0])).toEqual([NOT_FOUND, NOT_FOUND]);
    expect(await tryBoth(mentor, participantIds[0])).toEqual([NOT_FOUND, NOT_FOUND]);
    expect(await tryBoth(student, 999)).toEqual([NOT_FOUND, NOT_FOUND]);
    expect(await db.sessionReport.count()).toBe(0);
  });

  it("no debería aceptar una inscripción de la que la persona salió ni una tutoría cancelada", async () => {
    const left = await createOpenSession(-2 * HOUR, [{ studentId: student.id, status: "left" }]);
    const canceled = await createOpenSession(-2 * HOUR, JOINED, { status: "canceled" });
    for (const [id] of [left.participantIds, canceled.participantIds]) {
      expect(await tryBoth(student, id)).toEqual([NOT_FOUND, NOT_FOUND]);
      expect(await tryBoth(tutor, id)).toEqual([NOT_FOUND, NOT_FOUND]);
    }
  });
});
