import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    course: { findUnique: vi.fn() },
    courseFollow: { findMany: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
  },
}));

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { setCourseFollow } from "@/actions/course-follows";
import { getFollowedCourses } from "@/data/course-follows";
import { db } from "@/lib/db";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "ana" } } as any);
  vi.mocked(db.course.findUnique).mockResolvedValue({ id: 1 } as any);
});

const nothingWritten = () => {
  expect(db.courseFollow.createMany).not.toHaveBeenCalled();
  expect(db.courseFollow.deleteMany).not.toHaveBeenCalled();
};

describe("actions/course-follows - setCourseFollow", () => {
  it("debería rechazar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    expect(await setCourseFollow({ courseId: 1, follow: true })).toHaveProperty("error");
    nothingWritten();
  });

  it.each([[0], [-1], [1.5], ["1"], [undefined]])(
    "debería rechazar el id de materia %s",
    async (courseId) => {
      expect(await setCourseFollow({ courseId, follow: true } as any)).toHaveProperty("error");
      nothingWritten();
    }
  );

  it("debería seguir a nombre de la sesión, aunque el cliente mande otro usuario", async () => {
    const values = { courseId: 1, follow: true, userId: "otra" };
    expect(await setCourseFollow(values)).toEqual({ success: true });
    expect(db.courseFollow.createMany).toHaveBeenCalledWith({
      data: [{ userId: "ana", courseId: 1 }],
      skipDuplicates: true,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/home");
  });

  it("debería dejar de seguir solo la materia y la cuenta de la sesión", async () => {
    expect(await setCourseFollow({ courseId: 1, follow: false })).toEqual({ success: true });
    expect(db.courseFollow.deleteMany).toHaveBeenCalledWith({
      where: { userId: "ana", courseId: 1 },
    });
  });

  it("debería avisar si la materia no existe", async () => {
    vi.mocked(db.course.findUnique).mockResolvedValue(null);
    expect(await setCourseFollow({ courseId: 99, follow: true })).toHaveProperty("error");
    nothingWritten();
  });

  it("debería devolver un error, sin lanzar, si falla la base", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(db.courseFollow.createMany).mockRejectedValue(new Error("db caída"));
    expect(await setCourseFollow({ courseId: 1, follow: true })).toHaveProperty("error");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("data/course-follows - getFollowedCourses", () => {
  it("debería lanzar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    await expect(getFollowedCourses()).rejects.toThrow("Unauthorized");
  });

  it("debería devolver solo las materias de la sesión", async () => {
    vi.mocked(db.courseFollow.findMany).mockResolvedValue([
      { course: { id: 1, name: "Cálculo 1" } },
    ] as any);
    expect(await getFollowedCourses()).toEqual([{ id: 1, name: "Cálculo 1" }]);
    expect(vi.mocked(db.courseFollow.findMany).mock.calls[0][0]!.where).toEqual({ userId: "ana" });
  });
});
