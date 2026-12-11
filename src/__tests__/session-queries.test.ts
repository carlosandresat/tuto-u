import { vi, describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import {
  getSessionCalendarEvent,
  getStudentSessions,
  getTutorSessions,
} from "@/data/sessions";

vi.mock("@/lib/db", () => ({
  db: { individualSession: { findMany: vi.fn(), findFirst: vi.fn() } },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

const person = {
  firstname: "Ana",
  lastname: "Pérez",
  email: "ana@yachaytech.edu.ec",
  whatsapp: "+593999999999",
};

const row = (status: string) => ({
  id: 1,
  status,
  sessionDateTime: new Date("2026-12-17T21:00:00.000Z"),
  place: "Virtual",
  online: true,
  meetingUrl: "https://meet.google.com/abc-defg-hij",
  duration: 60,
  price: 5,
  topic: "Integrales",
  studentRating: null,
  tutorRating: null,
  course: { name: "Cálculo 1" },
  tutor: person,
  student: person,
});

describe("enlace de la videollamada en las tarjetas", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user1" } } as any);
  });

  it.each([
    ["getStudentSessions", getStudentSessions],
    ["getTutorSessions", getTutorSessions],
  ])("%s debería entregar el enlace solo con la sesión aceptada", async (_name, query) => {
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      row("accepted"),
      row("requested"),
      row("canceled"),
    ] as any);

    const sessions = await query();

    expect(sessions.map((s) => [s.status, s.online, s.meetingUrl])).toEqual([
      ["accepted", true, "https://meet.google.com/abc-defg-hij"],
      ["requested", true, null],
      ["canceled", true, null],
    ]);
  });
});

describe("evento de calendario de una sesión", () => {
  const calendarRow = {
    id: 9,
    studentId: "student1",
    sessionDateTime: new Date("2026-12-17T21:00:00.000Z"),
    duration: 60,
    topic: "Integrales",
    online: false,
    place: "Biblioteca",
    meetingUrl: null,
    course: { name: "Cálculo 1" },
    student: { firstname: "Ana", lastname: "Pérez" },
    tutor: { firstname: "Tito", lastname: "Tutor" },
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("debería rechazar sin sesión activa", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    await expect(getSessionCalendarEvent(9)).rejects.toThrow("Unauthorized");
    expect(db.individualSession.findFirst).not.toHaveBeenCalled();
  });

  it("debería buscar solo sesiones aceptadas en las que participa el usuario", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "student1" } } as any);
    vi.mocked(db.individualSession.findFirst).mockResolvedValue(null);

    expect(await getSessionCalendarEvent(9)).toBeNull();
    expect(db.individualSession.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 9,
          status: "accepted",
          OR: [{ studentId: "student1" }, { tutorId: "student1" }],
        },
      })
    );
  });

  it.each([
    ["student1", "Tito Tutor"],
    ["tutor1", "Ana Pérez"],
  ])("para %s debería nombrar a la otra persona", async (userId, withName) => {
    vi.mocked(auth).mockResolvedValue({ user: { id: userId } } as any);
    vi.mocked(db.individualSession.findFirst).mockResolvedValue(calendarRow as any);

    const event = await getSessionCalendarEvent(9);

    expect(event).toMatchObject({ sessionId: 9, courseName: "Cálculo 1", withName, place: "Biblioteca" });
  });

  it("no debería consultar la base con un id inválido", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "student1" } } as any);

    expect(await getSessionCalendarEvent(Number("abc"))).toBeNull();
    expect(db.individualSession.findFirst).not.toHaveBeenCalled();
  });
});
