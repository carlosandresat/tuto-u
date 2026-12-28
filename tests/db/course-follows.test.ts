import { beforeEach, describe, expect, it, vi } from "vitest";
import { setCourseFollow } from "@/actions/course-follows";
import { getFollowedCourses } from "@/data/course-follows";
import { eraseAccount } from "@/lib/account-deletion";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";

const { student, otherStudent } = FICTIONAL_USERS;
const { regular, leveling } = FICTIONAL_COURSES;

beforeEach(async () => {
  vi.clearAllMocks();
  await resetDatabase();
  signInAs(student);
});

describe("seguir materias", () => {
  it("debería guardar una sola fila aunque lleguen varias peticiones a la vez", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => setCourseFollow({ courseId: regular.id, follow: true }))
    );
    expect(results).toEqual(Array(5).fill({ success: true }));
    expect(await db.courseFollow.count()).toBe(1);
  });

  it("debería listar por nombre y no mezclar cuentas", async () => {
    await setCourseFollow({ courseId: leveling.id, follow: true });
    await setCourseFollow({ courseId: regular.id, follow: true });
    signInAs(otherStudent);
    await setCourseFollow({ courseId: regular.id, follow: true });
    await setCourseFollow({ courseId: regular.id, follow: false });
    expect(await getFollowedCourses()).toEqual([]);

    signInAs(student);
    expect((await getFollowedCourses()).map(({ name }) => name)).toEqual([
      regular.name,
      leveling.name,
    ]);
  });

  it("debería borrarlas al eliminar la cuenta", async () => {
    await setCourseFollow({ courseId: regular.id, follow: true });
    await eraseAccount(student.id);
    expect(await db.courseFollow.count()).toBe(0);
  });
});
