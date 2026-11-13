import { vi, describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { getCourses } from "@/data/courses";

vi.mock("@/lib/db", () => ({
  db: {
    course: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

describe("getCourses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("debería lanzar un error si no hay sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    await expect(getCourses()).rejects.toThrow("Unauthorized");
    expect(db.course.findMany).not.toHaveBeenCalled();
  });

  it("debería devolver los cursos ordenados por nombre", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
    const courses = [
      { id: 1, name: "Álgebra" },
      { id: 2, name: "Cálculo" },
    ];
    vi.mocked(db.course.findMany).mockResolvedValue(courses as any);

    const result = await getCourses();

    expect(result).toEqual(courses);
    expect(db.course.findMany).toHaveBeenCalledWith({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  });
});
