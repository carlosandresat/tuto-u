import { vi, describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { getActiveMentorIds } from "@/lib/mentors";
import { getRatedStudents, getRatedTutors } from "@/actions/rating-data";

vi.mock("@/lib/db", () => ({
  db: {
    user: { findMany: vi.fn() },
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

vi.mock("@/lib/mentors", () => ({ getActiveMentorIds: vi.fn() }));

/** El `where` que debe filtrar cada sesión que entra al promedio. */
const expectCountedFilter = (where: any, ratingField: string) => {
  expect(where[ratingField]).toEqual({ not: null });
  expect(where.status).toBe("accepted");
  expect(where.reports).toEqual({ none: {} });
  expect(where.sessionDateTime.lt).toBeInstanceOf(Date);
  expect(where.sessionDateTime.lt.getTime()).toBeLessThanOrEqual(Date.now());
  expect(where.sessionDateTime.gte).toBeInstanceOf(Date);
};

describe("Promedios públicos de calificación", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
    vi.mocked(getActiveMentorIds).mockResolvedValue(new Set());
  });

  describe("getRatedTutors", () => {
    it("debería contar solo sesiones aceptadas, pasadas y sin reporte", async () => {
      vi.mocked(db.user.findMany).mockResolvedValue([]);

      await getRatedTutors();

      const args = vi.mocked(db.user.findMany).mock.calls[0][0] as any;
      expectCountedFilter(args.where.tutorSessions.some, "studentRating");
      expectCountedFilter(args.select.tutorSessions.where, "studentRating");
    });

    it("debería promediar las notas y ordenar de mayor a menor", async () => {
      vi.mocked(db.user.findMany).mockResolvedValue([
        {
          id: "t1",
          firstname: "Tito",
          lastname: "Uno",
          image: null,
          tutorSessions: [{ studentRating: 3 }, { studentRating: 4 }],
        },
        {
          id: "t2",
          firstname: "Tana",
          lastname: "Dos",
          image: null,
          tutorSessions: [{ studentRating: 5 }],
        },
      ] as any);
      vi.mocked(getActiveMentorIds).mockResolvedValue(new Set(["t1"]));

      const result = await getRatedTutors();

      expect(result).toEqual([
        { id: "t2", tutor: "Tana Dos", isMentor: false, pic_url: null, rating: 5, nreviews: 1 },
        { id: "t1", tutor: "Tito Uno", isMentor: true, pic_url: null, rating: 3.5, nreviews: 2 },
      ]);
    });

    it("debería lanzar sin sesión iniciada", async () => {
      vi.mocked(auth).mockResolvedValue(null as any);

      await expect(getRatedTutors()).rejects.toThrow();
      expect(db.user.findMany).not.toHaveBeenCalled();
    });
  });

  describe("getRatedStudents", () => {
    it("debería contar solo sesiones aceptadas, pasadas y sin reporte", async () => {
      vi.mocked(db.user.findMany).mockResolvedValue([]);

      await getRatedStudents();

      const args = vi.mocked(db.user.findMany).mock.calls[0][0] as any;
      expectCountedFilter(args.where.studentSessions.some, "tutorRating");
      expectCountedFilter(args.select.studentSessions.where, "tutorRating");
    });

    it("debería promediar las notas que dieron los tutores", async () => {
      vi.mocked(db.user.findMany).mockResolvedValue([
        {
          id: "s1",
          firstname: "Ana",
          lastname: "Alumna",
          image: "a.png",
          studentSessions: [{ tutorRating: 4 }, { tutorRating: 5 }],
        },
      ] as any);

      const result = await getRatedStudents();

      expect(result).toEqual([
        { id: "s1", student: "Ana Alumna", pic_url: "a.png", rating: 4.5, nreviews: 2 },
      ]);
    });
  });
});
