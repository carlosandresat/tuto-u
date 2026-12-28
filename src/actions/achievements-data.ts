"use server";

import { db } from "@/lib/db";
import { auth } from "@/auth";
import { ACHIEVEMENT_IDS } from "@/lib/achievements";
import { syncMentorAchievements } from "@/lib/mentors";
import { hasEnded } from "@/lib/open-session-rules";
import { WITHOUT_VALID_REPORT } from "@/lib/report-status";

/**
 * Tutorías que suman para los logros. Una reportada no suma, salvo que el reporte
 * se declare infundado. Una abierta cuenta 1 cuando termina: para el estudiante, si su
 * inscripción no tiene reporte; para el tutor, si queda al menos una inscripción sin
 * reporte, sin importar cuántas haya.
 */
const countCompletedSessions = async (userId: string) => {
  const now = new Date();
  const individual = {
    status: "accepted",
    sessionDateTime: { lt: now },
    reports: WITHOUT_VALID_REPORT,
  };
  const open = { status: "published", startsAt: { lt: now } };
  const counted = { status: "joined", reports: WITHOUT_VALID_REPORT };
  const select = { startsAt: true, duration: true };

  const [asStudent, asTutor, joined, taught] = await Promise.all([
    db.individualSession.count({ where: { studentId: userId, ...individual } }),
    db.individualSession.count({ where: { tutorId: userId, ...individual } }),
    db.openSession.findMany({
      where: { ...open, participants: { some: { studentId: userId, ...counted } } },
      select,
    }),
    db.openSession.findMany({
      where: { ...open, tutorId: userId, participants: { some: counted } },
      select,
    }),
  ]);

  const countEnded = (sessions: { startsAt: Date; duration: number }[]) =>
    sessions.filter(({ startsAt, duration }) => hasEnded(startsAt, duration, now)).length;
  return {
    completedStudentSessions: asStudent + countEnded(joined),
    completedTutorSessions: asTutor + countEnded(taught),
  };
};

export const getUserAchievements = async (userId: string) => {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }

  try {
    // Obtiene los logros con detalles y cuenta cuántos usuarios tienen cada logro
    const achievements = await db.userAchievement.findMany({
      where: {
        userId: userId,
      },
      include: {
        achievement: {
          include: {
            users: true, // Necesitamos esto para contar los usuarios más adelante
          },
        },
      },
    });

    // Mapea los resultados para incluir los detalles del logro y la cuenta de usuarios
    const results = achievements.map((ua) => ({
      id: ua.achievement.id,
      name: ua.achievement.name,
      description: ua.achievement.description,
      tier: ua.achievement.tier,
      imageUrl: ua.achievement.imageUrl,
      userCount: ua.achievement.users.length,
      isInverted: ua.achievement.isInverted,
    }));

    return results;
  } catch (error) {
    console.error("Failed to fetch user achievements:", error);
    throw new Error("Unable to fetch user achievements.");
  }
};

export const getAllAchievementsWithProgress = async () => {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized: no active session.");
  }
  const userId = session.user.id;

  try {
    // …el cuerpo entero sin tocar…
    // 1. Obtener conteo de sesiones completadas como estudiante y como tutor
    const { completedStudentSessions, completedTutorSessions } =
      await countCompletedSessions(userId);

    // 2. Otorgar los logros "Mentor <periodo>" de los periodos ya iniciados
    // (sincronización perezosa, ver src/lib/mentors.ts)
    const currentUser = await db.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (currentUser?.email) {
      await syncMentorAchievements(userId, currentUser.email);
    }

    // 3. Obtener logros actualmente desbloqueados por el usuario
    const userAchievements = await db.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true },
    });
    const ownedIds = new Set(userAchievements.map((ua) => ua.achievementId));

    // 4. Sincronizar automáticamente logros basados en umbrales de sesiones
    const achievementsToUnlock: number[] = [];
    if (completedStudentSessions >= 5 && !ownedIds.has(ACHIEVEMENT_IDS.STUDENT_BRONZE)) achievementsToUnlock.push(ACHIEVEMENT_IDS.STUDENT_BRONZE);
    if (completedStudentSessions >= 15 && !ownedIds.has(ACHIEVEMENT_IDS.STUDENT_SILVER)) achievementsToUnlock.push(ACHIEVEMENT_IDS.STUDENT_SILVER);
    if (completedStudentSessions >= 30 && !ownedIds.has(ACHIEVEMENT_IDS.STUDENT_GOLD)) achievementsToUnlock.push(ACHIEVEMENT_IDS.STUDENT_GOLD);

    if (completedTutorSessions >= 5 && !ownedIds.has(ACHIEVEMENT_IDS.TUTOR_BRONZE)) achievementsToUnlock.push(ACHIEVEMENT_IDS.TUTOR_BRONZE);
    if (completedTutorSessions >= 15 && !ownedIds.has(ACHIEVEMENT_IDS.TUTOR_SILVER)) achievementsToUnlock.push(ACHIEVEMENT_IDS.TUTOR_SILVER);
    if (completedTutorSessions >= 30 && !ownedIds.has(ACHIEVEMENT_IDS.TUTOR_GOLD)) achievementsToUnlock.push(ACHIEVEMENT_IDS.TUTOR_GOLD);

    for (const achId of achievementsToUnlock) {
      await db.userAchievement.create({
        data: {
          userId,
          achievementId: achId,
        },
      });
      ownedIds.add(achId);
    }

    // 5. Re-obtener los logros del usuario con sus fechas de obtención correspondientes
    const finalUserAchievements = await db.userAchievement.findMany({
      where: { userId },
    });
    const achievementDateMap = new Map<number, Date>();
    finalUserAchievements.forEach((ua) => {
      achievementDateMap.set(ua.achievementId, ua.achievedDate);
    });

    // 6. Obtener todos los logros disponibles con sus contadores de usuarios totales
    // Los logros de periodo solo se muestran a quien los tiene: para el resto
    // serían una lista creciente de logros bloqueados imposibles de ganar.
    const allAchievements = (
      await db.achievement.findMany({
        include: {
          users: true,
          period: { select: { id: true } },
        },
      })
    ).filter((ach) => ach.period === null || ownedIds.has(ach.id));

    // 7. Mapear cada logro con su respectivo progreso e información de desbloqueo
    const results = allAchievements.map((ach) => {
      const isOwned = ownedIds.has(ach.id);
      const achievedDate = achievementDateMap.get(ach.id) || null;
      const userCount = ach.users.length;

      // Calcular el progreso específico para cada tipo de logro
      let currentProgress = 0;
      let targetProgress = 1;

      if (ach.id === ACHIEVEMENT_IDS.STUDENT_GOLD) {
        // Estudiante de Oro
        currentProgress = completedStudentSessions;
        targetProgress = 30;
      } else if (ach.id === ACHIEVEMENT_IDS.STUDENT_SILVER) {
        // Estudiante de Plata
        currentProgress = completedStudentSessions;
        targetProgress = 15;
      } else if (ach.id === ACHIEVEMENT_IDS.STUDENT_BRONZE) {
        // Estudiante de Bronce
        currentProgress = completedStudentSessions;
        targetProgress = 5;
      } else if (ach.id === ACHIEVEMENT_IDS.TUTOR_GOLD) {
        // Tutor de Oro
        currentProgress = completedTutorSessions;
        targetProgress = 30;
      } else if (ach.id === ACHIEVEMENT_IDS.TUTOR_SILVER) {
        // Tutor de Plata
        currentProgress = completedTutorSessions;
        targetProgress = 15;
      } else if (ach.id === ACHIEVEMENT_IDS.TUTOR_BRONZE) {
        // Tutor de Bronce
        currentProgress = completedTutorSessions;
        targetProgress = 5;
      } else {
        // Logros no cuantitativos / binarios
        currentProgress = isOwned ? 1 : 0;
        targetProgress = 1;
      }

      const percentage = Math.min(100, Math.round((currentProgress / targetProgress) * 100));

      return {
        id: ach.id,
        name: ach.name,
        description: ach.description,
        tier: ach.tier,
        imageUrl: ach.imageUrl,
        isInverted: ach.isInverted,
        userCount,
        isOwned,
        achievedDate,
        progress: {
          current: currentProgress,
          target: targetProgress,
        },
        percentage,
      };
    });

    // Retornar las sesiones completadas junto con la lista de logros para estadísticas en el UI
    return {
      achievements: results,
      stats: {
        completedStudentSessions,
        completedTutorSessions,
        totalAchievements: results.length,
        ownedAchievements: results.filter((r) => r.isOwned).length,
      },
    };
  } catch (error) {
    console.error("Failed to fetch all achievements with progress:", error);
    throw new Error("Unable to fetch all achievements with progress.");
  }
};

