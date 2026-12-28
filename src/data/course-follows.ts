import { auth } from "@/auth";
import { db } from "@/lib/db";

export type FollowedCourse = { id: number; name: string };

/** Materias que sigue la persona de la sesión, por nombre. */
export const getFollowedCourses = async (): Promise<FollowedCourse[]> => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }

  const follows = await db.courseFollow.findMany({
    where: { userId: session.user.id },
    select: { course: { select: { id: true, name: true } } },
    orderBy: { course: { name: "asc" } },
  });
  return follows.map(({ course }) => course);
};
