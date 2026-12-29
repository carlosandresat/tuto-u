import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import {
  getPendingRatings,
  getRequestSummary,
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
  courseId: 7,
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
  cancelReason: "Tengo examen",
  reports: [] as { id: number }[],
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

describe("cancelación y reporte en las tarjetas", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user1" } } as any);
  });

  it.each([
    ["getStudentSessions", getStudentSessions],
    ["getTutorSessions", getTutorSessions],
  ])("%s debería entregar el motivo solo si se canceló, y solo el reporte propio", async (_name, query) => {
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      row("canceled"),
      { ...row("accepted"), reports: [{ id: 3 }] },
    ] as any);

    const sessions = await query();

    expect(sessions.map((s) => [s.status, s.cancelReason, s.reported])).toEqual([
      ["canceled", "Tengo examen", false],
      ["accepted", null, true],
    ]);
    const args = vi.mocked(db.individualSession.findMany).mock.calls[0][0] as any;
    expect(args.include.reports.where).toEqual({ reporterId: "user1" });
  });
});

describe("curso en la tarjeta del estudiante", () => {
  it("debería entregar el id del curso para buscar otro tutor, sin el contacto", async () => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user1" } } as any);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([row("requested")] as any);

    expect((await getStudentSessions())[0]).toMatchObject({
      courseId: 7,
      tutorEmail: "",
      tutorWhatsapp: null,
    });
  });
});

describe("resumen de una solicitud", () => {
  it("debería buscar solo entre las del estudiante e incluir el curso para buscar otro tutor", async () => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user1" } } as any);

    await getRequestSummary(5);

    const args = vi.mocked(db.individualSession.findFirst).mock.calls[0][0] as any;
    expect(args.where).toEqual({ id: 5, studentId: "user1" });
    expect(args.select.course).toEqual({ select: { id: true, name: true } });
    expect(args.select.tutor).toEqual({ select: { firstname: true, lastname: true } });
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

describe("tutorías por calificar", () => {
  const now = new Date("2026-12-20T15:00:00.000Z");
  const pendingRow = (id: number, studentId: string, start: string, duration = 60) => ({
    id,
    studentId,
    sessionDateTime: new Date(start),
    duration,
    course: { name: "Cálculo 1" },
    student: { firstname: "Ana", lastname: "Pérez" },
    tutor: { firstname: "Tito", lastname: "Tutor" },
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debería rechazar sin sesión activa", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    await expect(getPendingRatings()).rejects.toThrow("Unauthorized");
    expect(db.individualSession.findMany).not.toHaveBeenCalled();
  });

  it("debería buscar sesiones aceptadas de los últimos 30 días sin la calificación del usuario", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "user1" } } as any);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([]);

    expect(await getPendingRatings()).toEqual([]);
    expect(db.individualSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "accepted",
          sessionDateTime: { lt: now, gte: new Date("2026-11-20T15:00:00.000Z") },
          OR: [
            { studentId: "user1", studentRating: null },
            { tutorId: "user1", tutorRating: null },
          ],
          // Quien reportó no vuelve a verla, aunque su nota vuelva a null.
          reports: { none: { reporterId: "user1" } },
        },
      })
    );
  });

  it("debería indicar el papel del usuario y nombrar a la otra persona", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "student1" } } as any);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      pendingRow(1, "student1", "2026-12-19T20:00:00.000Z"),
      pendingRow(2, "otro", "2026-12-18T20:00:00.000Z"),
    ] as any);

    const pending = await getPendingRatings();

    expect(pending.map((p) => [p.sessionId, p.role, p.withName])).toEqual([
      [1, "student", "Tito Tutor"],
      [2, "tutor", "Ana Pérez"],
    ]);
  });

  it("no debería pedir calificar una tutoría que todavía no termina", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "student1" } } as any);
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      // Empezó hace 30 min y dura 1 h.
      pendingRow(1, "student1", "2026-12-20T14:30:00.000Z", 60),
      // Terminó justo ahora.
      pendingRow(2, "student1", "2026-12-20T14:00:00.000Z", 60),
    ] as any);

    const pending = await getPendingRatings();

    expect(pending.map((p) => p.sessionId)).toEqual([2]);
  });
});
