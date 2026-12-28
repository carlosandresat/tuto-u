import * as z from "zod";

export const SetCourseFollowSchema = z.object({
  courseId: z.number().int().positive(),
  follow: z.boolean(),
});
