import { vi, describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { getStudentSessions, getTutorSessions } from "@/data/sessions";

vi.mock("@/lib/db", () => ({
  db: { individualSession: { findMany: vi.fn() } },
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
