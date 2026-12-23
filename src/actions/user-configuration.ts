"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";

import {
  UserPricingSchema,
  UserCoursesSchema,
  UserBasicsSchema,
  TutorAvailabilityEntriesSchema,
  UserModalitySchema,
} from "@/schemas";

type ActionResult = { success: string } | { error: string };

const UNAUTHORIZED = { error: "Usuario NO AUTORIZADO" } as const;
const INVALID_FIELDS = { error: "Campos inválidos" } as const;

type PricingData = z.infer<typeof UserPricingSchema>;

/** Duración del formulario → minutos y campo de precio que le corresponde. */
const PRICING_DURATIONS: Record<string, { minutes: number; field: keyof PricingData }> = {
  "0.5h": { minutes: 30, field: "priceHalfHour" },
  "1h": { minutes: 60, field: "priceOneHour" },
  "1.5h": { minutes: 90, field: "priceOneHalfHour" },
  "2h": { minutes: 120, field: "priceTwoHours" },
  "2.5h": { minutes: 150, field: "priceTwoHalfHours" },
  "3h": { minutes: 180, field: "priceThreeHours" },
};

export const updateUserPricing = async (data: PricingData): Promise<ActionResult> => {
  const session = await auth();

  if (!session?.user?.id) {
    return UNAUTHORIZED;
  }
  const currentUserId = session.user.id;
  const validatedFields = UserPricingSchema.safeParse(data);

  if (!validatedFields.success) {
    return INVALID_FIELDS;
  }

  const prices = validatedFields.data;
  const durations = Array.from(new Set(prices.durations));
  const newPricing: { userId: string; duration: number; price: number }[] = [];

  for (const duration of durations) {
    const config = PRICING_DURATIONS[duration];
    if (!config) {
      return INVALID_FIELDS;
    }
    // Un precio vacío significa que la tutoría es gratuita.
    const price = Number(prices[config.field] ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      return { error: "Los precios no pueden ser negativos" };
    }
    newPricing.push({ userId: currentUserId, duration: config.minutes, price });
  }

  try {
    await db.$transaction([
      db.userPricingConfiguration.deleteMany({ where: { userId: currentUserId } }),
      db.userPricingConfiguration.createMany({ data: newPricing }),
    ]);
  } catch (error) {
    console.error(error);
    return { error: "No se pudieron guardar los precios" };
  }

  revalidatePath("/home/myprofile");
  return { success: "Precios actualizados" };
};

export const updateUserCourses = async (
  data: z.infer<typeof UserCoursesSchema>
): Promise<ActionResult> => {
  const session = await auth();

  if (!session?.user?.id) {
    return UNAUTHORIZED;
  }

  const currentUserId = session.user.id;
  const validatedFields = UserCoursesSchema.safeParse(data);

  if (!validatedFields.success) {
    return INVALID_FIELDS;
  }

  const courseIds = Array.from(new Set(validatedFields.data.courses));
  if (courseIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    return INVALID_FIELDS;
  }

  try {
    await db.$transaction([
      db.tutorCourse.deleteMany({ where: { tutorId: currentUserId } }),
      db.tutorCourse.createMany({
        data: courseIds.map((courseId) => ({ tutorId: currentUserId, courseId })),
      }),
    ]);
  } catch (error) {
    console.error(error);
    return { error: "No se pudieron guardar las asignaturas" };
  }

  revalidatePath("/home/myprofile");
  return { success: "Asignaturas actualizadas" };
};

export const updateUserAvailability = async (
  entries: z.infer<typeof TutorAvailabilityEntriesSchema>
): Promise<ActionResult> => {
  const session = await auth();

  if (!session?.user?.id) {
    return UNAUTHORIZED;
  }

  const currentUserId = session.user.id;
  const validatedFields = TutorAvailabilityEntriesSchema.safeParse(entries);

  if (!validatedFields.success) {
    return INVALID_FIELDS;
  }

  try {
    await db.$transaction([
      db.tutorAvailability.deleteMany({ where: { tutorId: currentUserId } }),
      db.tutorAvailability.createMany({
        data: validatedFields.data.map(({ dayOfWeek, timeSlot }) => ({
          tutorId: currentUserId,
          dayOfWeek,
          timeSlot,
        })),
      }),
    ]);
  } catch (error) {
    console.error(error);
    return { error: "No se pudo guardar el horario" };
  }

  revalidatePath("/home/myprofile");
  return { success: "Horario actualizado" };
};

export const updateUserDescription = async (
  data: z.infer<typeof UserBasicsSchema>
): Promise<ActionResult> => {
  const session = await auth();

  if (!session?.user?.id) {
    return UNAUTHORIZED;
  }
  const currentUserId = session.user.id;
  const validatedFields = UserBasicsSchema.safeParse(data);

  if (!validatedFields.success) {
    return INVALID_FIELDS;
  }

  const { description, whatsapp } = validatedFields.data;

  try {
    await db.user.update({
      where: { id: currentUserId },
      // Vacío borra el número guardado; si no llega, no se toca.
      data: { description, whatsapp: whatsapp === "" ? null : whatsapp },
    });
  } catch (error) {
    console.error(error);
    return { error: "No se pudo guardar tu información" };
  }

  revalidatePath("/home/myprofile");
  return { success: "Información actualizada" };
};

export const updateUserModality = async (
  data: z.infer<typeof UserModalitySchema>
): Promise<ActionResult> => {
  const session = await auth();

  if (!session?.user?.id) {
    return UNAUTHORIZED;
  }
  const currentUserId = session.user.id;
  const validatedFields = UserModalitySchema.safeParse(data);

  if (!validatedFields.success) {
    return INVALID_FIELDS;
  }

  const { sessionModality } = validatedFields.data;

  let username: string;
  try {
    const user = await db.user.update({
      where: { id: currentUserId },
      data: { sessionModality },
      select: { username: true },
    });
    username = user.username;
  } catch (error) {
    console.error(error);
    return { error: "No se pudo guardar tu modalidad" };
  }

  revalidatePath("/home/myprofile");
  // El perfil público muestra la modalidad; el username sale de la base, no del cliente.
  revalidatePath(`/${username}/profile`);
  return { success: "Modalidad actualizada" };
};
