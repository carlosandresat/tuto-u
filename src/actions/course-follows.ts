"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { SetCourseFollowSchema } from "@/schemas/course-follows";

/**
 * Sigue o deja de seguir una materia. Recibe el estado deseado, no «cambiar»:
 * así repetir la petición (doble clic, dos pestañas) da el mismo resultado.
 */
export const setCourseFollow = async (
  values: z.infer<typeof SetCourseFollowSchema>
): Promise<{ success: true } | { error: string }> => {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "Debes iniciar sesión para continuar." };
  }
  const currentUserId = session.user.id;

  const validatedFields = SetCourseFollowSchema.safeParse(values);
  if (!validatedFields.success) {
    return { error: "Esa materia no es válida." };
  }
  const { courseId, follow } = validatedFields.data;

  try {
    if (follow) {
      const course = await db.course.findUnique({
        where: { id: courseId },
        select: { id: true },
      });
      if (!course) {
        return { error: "Esa materia ya no existe." };
      }
      await db.courseFollow.createMany({
        data: [{ userId: currentUserId, courseId }],
        skipDuplicates: true,
      });
    } else {
      await db.courseFollow.deleteMany({ where: { userId: currentUserId, courseId } });
    }
  } catch (error) {
    console.error("[course-follows] No se pudo guardar el cambio", error);
    return { error: "No se pudo guardar el cambio. Inténtalo de nuevo." };
  }

  revalidatePath("/home");
  return { success: true };
};
