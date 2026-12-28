import { vi, describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { getActiveMentorIds } from "@/lib/mentors";
import {
  getPublicTutorRating,
  getRatedStudents,
  getRatedTutors,
  getTutorRatingSummaries,
} from "@/data/ratings";

vi.mock("@/lib/db", () => ({
  db: {
    user: { findMany: vi.fn() },
    individualSession: { groupBy: vi.fn() },
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

vi.mock("@/lib/mentors", () => ({ getActiveMentorIds: vi.fn() }));

/** El `where` que debe filtrar cada sesión que entra al promedio. */
const expectCountedFilter = (where: any, ratingField: string) => {
  expect(where[ratingField]).toEqual({ not: null });
  expect(where.status).toBe("accepted");
  // Un reporte infundado no quita la nota del promedio.
  expect(where.reports).toEqual({ none: { status: { not: "dismissed" } } });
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

describe("getTutorRatingSummaries", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
  });

  it("debería rechazar sin sesión activa", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    await expect(getTutorRatingSummaries(["tutor1"])).rejects.toThrow();
    expect(db.individualSession.groupBy).not.toHaveBeenCalled();
  });

  it("no debería consultar la base sin tutores", async () => {
    expect(await getTutorRatingSummaries([])).toEqual(new Map());
    expect(db.individualSession.groupBy).not.toHaveBeenCalled();
  });

  it("debería promediar solo las sesiones que cuentan, por tutor", async () => {
    vi.mocked(db.individualSession.groupBy).mockResolvedValue([
      { tutorId: "tutor1", _avg: { studentRating: "4.5" }, _count: { studentRating: 2 } },
    ] as any);

    const result = await getTutorRatingSummaries(["tutor1", "tutor2"]);

    const args = vi.mocked(db.individualSession.groupBy).mock.calls[0][0] as any;
    expect(args.where.tutorId).toEqual({ in: ["tutor1", "tutor2"] });
    expectCountedFilter(args.where, "studentRating");
    expect(result).toEqual(new Map([["tutor1", { rating: 4.5, reviews: 2 }]]));
  });
});

describe("getPublicTutorRating", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("debería funcionar sin sesión, para el perfil público", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    vi.mocked(db.individualSession.groupBy).mockResolvedValue([
      { tutorId: "tutor1", _avg: { studentRating: "4.8" }, _count: { studentRating: 5 } },
    ] as any);

    expect(await getPublicTutorRating("tutor1")).toEqual({ rating: 4.8, reviews: 5 });
    const args = vi.mocked(db.individualSession.groupBy).mock.calls[0][0] as any;
    expectCountedFilter(args.where, "studentRating");
    // Solo agregados: nada de comentarios ni de quién calificó.
    expect(args).not.toHaveProperty("select");
    expect(Object.keys(args).sort()).toEqual(["_avg", "_count", "by", "where"]);
  });

  it("debería devolver null si el tutor no tiene calificaciones", async () => {
    vi.mocked(db.individualSession.groupBy).mockResolvedValue([] as any);

    expect(await getPublicTutorRating("tutor1")).toBeNull();
  });
});
