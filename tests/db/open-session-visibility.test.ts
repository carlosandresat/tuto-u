import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { dismissOpenSession } from "@/actions/open-sessions";
import {
  getFollowedOpenSessions,
  getJoinedOpenSessions,
  getOpenSessionCalendarEvent,
  getTaughtOpenSessions,
  getUpcomingOpenSessions,
} from "@/data/open-sessions";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, mentor, student, otherStudent, admin } = FICTIONAL_USERS;
const { regular, leveling } = FICTIONAL_COURSES;
const HOUR = 60 * 60_000;
const MEETING_URL = "https://meet.example/secreto";
const WHATSAPP = { [tutor.id]: "+593990000001", [student.id]: "+593990000002" };

const createOpenSession = (overrides = {}) =>
  db.openSession.create({
    data: {
      tutorId: tutor.id,
      courseId: regular.id,
      startsAt: bookableStart(10),
      duration: 60,
      price: 2,
      capacity: 5,
      topic: "Tema de prueba",
      online: true,
      meetingUrl: MEETING_URL,
      ...overrides,
    },
  });

const joined = (...people: { id: string }[]) => ({
  participants: { create: people.map(({ id }) => ({ studentId: id })) },
});

const suspendTutor = () =>
  db.user.update({ where: { id: tutor.id }, data: { suspendedAt: new Date() } });

beforeEach(async () => {
  await resetDatabase();
  for (const [id, whatsapp] of Object.entries(WHATSAPP)) {
    await db.user.update({ where: { id }, data: { whatsapp } });
  }
});

/** Todo lo que recibe una pantalla, para buscar un dato que no debería estar. */
const everythingSeenBy = async (user: { id: string }) => {
  signInAs(user);
  return JSON.stringify([
    await getUpcomingOpenSessions(),
    await getFollowedOpenSessions(),
    await getJoinedOpenSessions(),
    await getTaughtOpenSessions(),
  ]);
};

describe("contactos, enlace y nombres de los inscritos", () => {
  it("no debería dar nada de eso a quien no está inscrito", async () => {
    await createOpenSession(joined(student));
    await db.courseFollow.create({ data: { userId: otherStudent.id, courseId: regular.id } });

    const seen = await everythingSeenBy(otherStudent);

    expect(seen).toContain("Tema de prueba");
    for (const secret of [
      MEETING_URL,
      tutor.email,
      WHATSAPP[tutor.id],
      student.id,
      student.firstname,
      student.email,
    ]) {
      expect(seen).not.toContain(secret);
    }
  });

  it("debería dar a un inscrito el contacto del tutor y el enlace, no los demás inscritos", async () => {
    await createOpenSession(joined(student, otherStudent));

    const seen = await everythingSeenBy(otherStudent);
    const [session] = await getJoinedOpenSessions();

    expect(session.tutorContact).toEqual({
      name: "Tutor Ficticio",
      email: tutor.email,
      whatsapp: WHATSAPP[tutor.id],
    });
    expect(session.meetingUrl).toBe(MEETING_URL);
    for (const secret of [student.id, student.firstname, student.email, WHATSAPP[student.id]]) {
      expect(seen).not.toContain(secret);
    }
  });

  it("debería dejar de darlos al salir", async () => {
    await createOpenSession({
      participants: { create: { studentId: student.id, status: "left" } },
    });
    const seen = await everythingSeenBy(student);
    expect(seen).not.toContain(tutor.email);
    expect(seen).not.toContain(MEETING_URL);
  });

  it("debería dejar de darlos al cancelarse, pero seguir mostrándola con su motivo", async () => {
    await createOpenSession({ status: "canceled", cancelReason: "Motivo", ...joined(student) });
    signInAs(student);
    expect(await getJoinedOpenSessions()).toEqual([
      expect.objectContaining({
        state: "canceled",
        tutorContact: null,
        meetingUrl: null,
        cancelReason: "Motivo",
      }),
    ]);
  });

  it("debería dar al tutor el contacto de los inscritos y solo el nombre de quien salió", async () => {
    await createOpenSession({
      participants: {
        create: [{ studentId: student.id }, { studentId: otherStudent.id, status: "left" }],
      },
    });
    const seen = await everythingSeenBy(tutor);
    const [session] = await getTaughtOpenSessions();

    expect(session.attendees).toEqual([
      {
        participantId: expect.any(Number),
        name: "Estudiante Uno Ficticio",
        email: student.email,
        whatsapp: WHATSAPP[student.id],
        ownRating: null,
        reported: false,
        canRate: false,
        canReport: false,
      },
    ]);
    expect(session.leftNames).toEqual(["Estudiante Dos Ficticio"]);
    expect(session.seatsLeft).toBe(4);
    expect(seen).not.toContain(otherStudent.email);
  });

  it("debería lanzar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    for (const read of [
      getUpcomingOpenSessions,
      getFollowedOpenSessions,
      getJoinedOpenSessions,
      getTaughtOpenSessions,
      () => getOpenSessionCalendarEvent(1),
    ]) {
      await expect(read()).rejects.toThrow("Unauthorized");
    }
  });
});

describe("lista de próximas", () => {
  it("debería incluir las llenas y las cerradas, no las empezadas ni las canceladas", async () => {
    await createOpenSession({ capacity: 2, ...joined(otherStudent, admin) });
    await createOpenSession({ startsAt: new Date(Date.now() + HOUR) });
    await createOpenSession({ startsAt: new Date(Date.now() - 60_000) });
    await createOpenSession({ status: "canceled" });
    signInAs(student);

    expect((await getUpcomingOpenSessions()).map(({ state }) => state)).toEqual([
      "closed",
      "full",
    ]);
  });

  it("debería ocultar las de un tutor suspendido, salvo a quien ya está inscrito", async () => {
    await createOpenSession(joined(student));
    signInAs(student);
    expect((await getJoinedOpenSessions())[0].tutorUsername).toBe(tutor.username);
    await suspendTutor();

    signInAs(otherStudent);
    expect(await getUpcomingOpenSessions()).toEqual([]);
    signInAs(student);
    expect(await getUpcomingOpenSessions()).toHaveLength(1);
    const [session] = await getJoinedOpenSessions();
    expect(session.tutorContact?.email).toBe(tutor.email);
    // Su perfil está oculto: la tarjeta no debe enlazarlo.
    expect(session.tutorUsername).toBeNull();
  });
});

describe("abiertas de las materias que sigue", () => {
  const seenIds = async () => (await getFollowedOpenSessions()).map(({ id }) => id);

  beforeEach(async () => {
    signInAs(student);
    await db.courseFollow.create({ data: { userId: student.id, courseId: regular.id } });
  });

  it("debería mostrar solo las que admiten a la persona", async () => {
    const { id } = await createOpenSession({ participants: {
      create: { studentId: student.id, status: "left" },
    } });
    await createOpenSession({ courseId: leveling.id }); // No la sigue.
    await createOpenSession({ tutorId: student.id });
    await createOpenSession(joined(student));
    await createOpenSession({ capacity: 2, ...joined(otherStudent, admin) });
    await createOpenSession({ startsAt: new Date(Date.now() + HOUR) });
    await createOpenSession({ status: "canceled" });

    expect(await seenIds()).toEqual([id]);
    await suspendTutor();
    expect(await seenIds()).toEqual([]);
  });

  it("debería ocultar la que cerró, solo a ella y solo en el inicio", async () => {
    const { id } = await createOpenSession();
    expect(await dismissOpenSession(id)).toHaveProperty("success");
    expect(await dismissOpenSession(id)).toHaveProperty("success");
    expect(await seenIds()).toEqual([]);
    expect(await getUpcomingOpenSessions()).toHaveLength(1);

    await db.courseFollow.create({ data: { userId: otherStudent.id, courseId: regular.id } });
    signInAs(otherStudent);
    expect(await seenIds()).toEqual([id]);
  });

  it("debería devolver un error si la tutoría no existe", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await dismissOpenSession(999)).toHaveProperty("error");
  });
});

describe("evento de calendario", () => {
  const eventFor = (user: { id: string }, id: number) => {
    signInAs(user);
    return getOpenSessionCalendarEvent(id);
  };

  it("debería darlo solo al tutor y a los inscritos", async () => {
    const { id } = await createOpenSession({
      participants: {
        create: [{ studentId: student.id }, { studentId: otherStudent.id, status: "left" }],
      },
    });
    expect(await eventFor(student, id)).toMatchObject({
      uid: `open-session-${id}@tutou.app`,
      withName: "Tutor Ficticio",
      meetingUrl: MEETING_URL,
    });
    expect(await eventFor(tutor, id)).toMatchObject({ withName: null });
    expect(await eventFor(otherStudent, id)).toBeNull();
    expect(await eventFor(mentor, id)).toBeNull();

    await db.openSession.update({ where: { id }, data: { status: "canceled" } });
    expect(await eventFor(student, id)).toBeNull();
    expect(await eventFor(student, NaN)).toBeNull();
  });
});
