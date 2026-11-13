import { auth } from "@/auth";
import { db } from "@/lib/db";

export const getCourses = async () => {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }

  return db.course.findMany({
    select: {
      id: true,
      name: true,
    },
    orderBy: {
      name: "asc",
    },
  });
};
