import { beforeEach, describe, expect, it } from "vitest";
import { dismissOpenSession } from "@/actions/open-sessions";
import { getPendingOpenRatings } from "@/data/open-session-feedback";
import { FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";
import { DAY, HOUR, MINUTE, createOpenSession, createReport } from "./past-open-sessions";

const { tutor, student, otherStudent } = FICTIONAL_USERS;
const JOINED = [{ studentId: student.id }, { studentId: otherStudent.id }];

beforeEach(resetDatabase);

describe("abiertas por calificar", () => {
  it("debería pedirle al inscrito solo las terminadas, en plazo y sin opinar", async () => {
    const older = await createOpenSession(-3 * DAY, JOINED);
    const recent = await createOpenSession(-2 * HOUR, JOINED);
    await createOpenSession(-HOUR + MINUTE, JOINED); // Sigue en curso.
    await createOpenSession(-31 * DAY, JOINED);
    await createOpenSession(-DAY, JOINED, { status: "canceled" });
    await createOpenSession(-DAY, [{ studentId: student.id, status: "left" }]);
    await createOpenSession(-DAY, [{ studentId: student.id, studentRating: 0 }]);
    const reported = await createOpenSession(-DAY, JOINED);
    await createReport(reported.participantIds[0], student.id, "dismissed");
    signInAs(student);

    const { asStudent, asTutor } = await getPendingOpenRatings();

    expect(asStudent).toEqual([
      expect.objectContaining({ participantId: recent.participantIds[0], tutorName: "Tutor Ficticio" }),
      expect.objectContaining({ participantId: older.participantIds[0] }),
    ]);
    expect(asTutor).toEqual([]);
  });

  it("debería darle al tutor una fila por sesión, con sus inscritos", async () => {
    const { id } = await createOpenSession(-2 * HOUR, [
      { studentId: student.id, tutorRating: 4 },
      { studentId: otherStudent.id },
    ]);
    // Nada que calificar: sin inscritos, y con todos calificados.
    await createOpenSession(-DAY);
    await createOpenSession(-DAY, [{ studentId: student.id, tutorRating: 4 }]);
    signInAs(tutor);

    const { asStudent, asTutor } = await getPendingOpenRatings();

    expect(asStudent).toEqual([]);
    expect(asTutor).toEqual([
      {
        openSessionId: id,
        courseName: "Curso Ficticio",
        startsAt: expect.any(Date),
        attendees: [
          {
            participantId: expect.any(Number),
            name: "Estudiante Uno Ficticio",
            ownRating: 4,
            reported: false,
            canRate: false,
            canReport: true,
          },
          expect.objectContaining({ name: "Estudiante Dos Ficticio", canRate: true }),
        ],
      },
    ]);
  });

  it("debería dejar de mostrarle al tutor la que ocultó, sin ocultársela a los inscritos", async () => {
    const { id } = await createOpenSession(-2 * HOUR, JOINED);
    signInAs(tutor);
    expect(await dismissOpenSession(id)).toHaveProperty("success");
    expect((await getPendingOpenRatings()).asTutor).toEqual([]);
    signInAs(student);
    expect((await getPendingOpenRatings()).asStudent).toHaveLength(1);
  });
});
