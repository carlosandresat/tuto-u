import bcrypt from "bcryptjs";
import { Prisma } from "@/generated/prisma/client";
import { startedRegularPeriodWhere } from "@/lib/academic-period";
import { appSlotToUtcSlot } from "@/lib/app-time";
import { db } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/legal";

/**
 * Único registro de usuarios de prueba. Son inventados: no representan a nadie.
 * Los usan `pnpm test:db` y `pnpm test:users` (rama de desarrollo de Neon).
 *
 * Los `id` son fijos y no tienen el formato que genera la app (cuid), así que
 * identifican sin duda las filas creadas aquí. Nada de este archivo modifica ni
 * borra una fila de otra persona: si haría falta, se detiene sin cambiar nada.
 */
const fictionalUser = (key: string, firstname: string, lastname = "Ficticio") => ({
  id: `ficticio-${key}`,
  email: `ficticio.${key}@yachaytech.edu.ec`,
  username: `ficticio${key}`,
  firstname,
  lastname,
});

export const FICTIONAL_USERS = {
  /** Da los dos cursos y cobra en ambos. */
  tutor: fictionalUser("tutor", "Tutor"),
  /** Igual que el tutor, pero mentor activo: el curso de nivelación es gratis. */
  mentor: fictionalUser("mentor", "Mentor"),
  student: fictionalUser("estudiante1", "Estudiante Uno"),
  otherStudent: fictionalUser("estudiante2", "Estudiante Dos"),
  /** Solo es admin donde ADMIN_EMAILS incluya su correo (ver src/lib/admin.ts). */
  admin: fictionalUser("admin", "Admin"),
};

// Ids que las secuencias de la base no alcanzan.
export const FICTIONAL_SCHOOL = { id: 2_000_000_001, name: "Escuela Ficticia", code: "FICT" };
export const FICTIONAL_COURSES = {
  regular: { id: 2_000_000_001, name: "Curso Ficticio", isLeveling: false },
  leveling: { id: 2_000_000_002, name: "Nivelación Ficticia", isLeveling: true },
};

/** Precio en dólares por duración en minutos. */
export const FICTIONAL_PRICES = [
  { duration: 60, price: 5 },
  { duration: 120, price: 9 },
];

/** Horas de todos los días, en hora de Ecuador: de 08:00 a 20:00. */
const AVAILABLE_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

const UNIVERSITY_DOMAIN = "yachaytech.edu.ec";

/**
 * Semestre de reserva, solo si la base no tiene ninguno iniciado. Al ser del
 * año 2000, nunca le quita el lugar de semestre activo a uno real. La base exige
 * que todo semestre tenga su logro.
 */
const FALLBACK_ACHIEVEMENT = {
  id: 2_000_000_001,
  name: "Mentor Ficticio",
  description: "Logro del semestre ficticio.",
  tier: "unique",
  imageUrl: "mentor.png",
  isInverted: true,
};
const FALLBACK_PERIOD = {
  achievementId: FALLBACK_ACHIEVEMENT.id,
  year: 2000,
  term: 1,
  startsAt: new Date("2000-01-03T05:00:00.000Z"),
  endsAt: new Date("2000-07-01T05:00:00.000Z"),
};

const users = Object.values(FICTIONAL_USERS);
const userIds = users.map((user) => user.id);
const emails = users.map((user) => user.email);
const courses = Object.values(FICTIONAL_COURSES);
const courseIds = courses.map((course) => course.id);
const tutorIds = [FICTIONAL_USERS.tutor.id, FICTIONAL_USERS.mentor.id];

const TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 60_000 };

/** Motivo por el que no se hizo nada. El mensaje no incluye datos de otras personas. */
export class FictionalUsersError extends Error {}

const stop = (reason: string): never => {
  throw new FictionalUsersError(`${reason} No se cambió nada.`);
};

/** Se detiene si un correo, username o id reservado lo ocupa una fila que no se creó aquí. */
async function assertNothingTaken(tx: Prisma.TransactionClient) {
  const taken = await tx.user.count({
    where: {
      id: { notIn: userIds },
      OR: [
        { email: { in: emails, mode: "insensitive" } },
        { username: { in: users.map((user) => user.username) } },
      ],
    },
  });
  if (taken > 0) stop("Un correo o username ficticio ya pertenece a otra cuenta.");

  const school = await tx.school.findUnique({ where: { id: FICTIONAL_SCHOOL.id } });
  if (school && school.code !== FICTIONAL_SCHOOL.code) {
    stop(`La escuela ${FICTIONAL_SCHOOL.id} no es la ficticia.`);
  }
  const foreignCourses = await tx.course.count({
    where: { id: { in: courseIds }, schoolId: { not: FICTIONAL_SCHOOL.id } },
  });
  if (foreignCourses > 0) stop("Un id de curso ficticio ya pertenece a otro curso.");
}

/**
 * Crea los usuarios y sus datos, o los devuelve a su estado inicial si ya
 * existen. Conserva sus sesiones. Sin `password` no pueden iniciar sesión.
 */
export async function createFictionalUsers({ password }: { password?: string } = {}) {
  const passwordHash = password ? await bcrypt.hash(password, 10) : null;
  const now = new Date();

  await db.$transaction(async (tx) => {
    const university = await tx.university.findUnique({
      where: { emailDomain: UNIVERSITY_DOMAIN },
      select: { id: true },
    });
    if (!university) {
      return stop("Falta la universidad que crean las migraciones: aplícalas primero.");
    }
    await assertNothingTaken(tx);

    for (const { id, ...identity } of users) {
      const data = {
        ...identity,
        universityId: university.id,
        emailVerified: now,
        password: passwordHash,
        passwordChangedAt: null,
        termsAcceptedAt: now,
        termsVersion: TERMS_VERSION,
        deletedAt: null,
        suspendedAt: null,
        suspendedUntil: null,
        suspensionReason: null,
        image: null,
        description: null,
        whatsapp: null,
        role: "USER" as const,
        sessionModality: "BOTH" as const,
      };
      await tx.user.upsert({ where: { id }, create: { id, ...data }, update: data });
    }
    await tx.deletedAccountContact.deleteMany({ where: { userId: { in: userIds } } });

    const { id: schoolId, ...school } = FICTIONAL_SCHOOL;
    await tx.school.upsert({
      where: { id: schoolId },
      create: FICTIONAL_SCHOOL,
      update: school,
    });
    for (const { id, ...course } of courses) {
      const data = { ...course, schoolId };
      await tx.course.upsert({ where: { id }, create: { id, ...data }, update: data });
    }

    await deleteTutorSetup(tx);
    await tx.userPricingConfiguration.createMany({
      data: tutorIds.flatMap((userId) => FICTIONAL_PRICES.map((row) => ({ userId, ...row }))),
    });
    await tx.tutorCourse.createMany({
      data: tutorIds.flatMap((tutorId) => courseIds.map((courseId) => ({ tutorId, courseId }))),
    });
    await tx.tutorAvailability.createMany({
      data: tutorIds.flatMap((tutorId) =>
        [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) =>
          AVAILABLE_HOURS.map((timeSlot) => ({
            tutorId,
            ...appSlotToUtcSlot({ dayOfWeek, timeSlot }),
          }))
        )
      ),
    });

    // El mismo criterio que src/lib/mentors.ts: el último semestre ya iniciado.
    let period = await tx.academicPeriod.findFirst({
      where: startedRegularPeriodWhere(now),
      orderBy: { startsAt: "desc" },
      select: { id: true },
    });
    if (!period) {
      await tx.achievement.create({ data: FALLBACK_ACHIEVEMENT });
      period = await tx.academicPeriod.create({ data: FALLBACK_PERIOD, select: { id: true } });
    }
    const assignment = { email: FICTIONAL_USERS.mentor.email, periodId: period.id };
    await tx.mentorAssignment.upsert({
      where: { email_periodId: assignment },
      create: assignment,
      update: {},
    });
  }, TRANSACTION_OPTIONS);
}

async function deleteTutorSetup(tx: Prisma.TransactionClient) {
  await tx.userPricingConfiguration.deleteMany({ where: { userId: { in: userIds } } });
  await tx.tutorCourse.deleteMany({ where: { tutorId: { in: userIds } } });
  await tx.tutorAvailability.deleteMany({ where: { tutorId: { in: userIds } } });
}

/**
 * Borra los usuarios ficticios y todo lo suyo, incluidas las sesiones entre
 * ellos, individuales y abiertas. Si algo involucra a otra persona, se detiene sin
 * borrar nada: una sesión compartida también es historial de la otra parte.
 */
export async function removeFictionalUsers() {
  await db.$transaction(async (tx) => {
    // Bloquea las filas para que nadie las referencie entre la revisión y el borrado.
    await tx.$executeRaw`SELECT 1 FROM users WHERE id IN (${Prisma.join(userIds)}) FOR UPDATE`;
    await tx.$executeRaw`SELECT 1 FROM schools WHERE id = ${FICTIONAL_SCHOOL.id} FOR UPDATE`;
    await tx.$executeRaw`SELECT 1 FROM courses WHERE id IN (${Prisma.join(courseIds)}) FOR UPDATE`;
    // Unirse a una abierta u ocultarla apunta a la sesión, no a su tutor.
    await tx.$executeRaw`
      SELECT 1 FROM open_sessions
      WHERE tutor_id IN (${Prisma.join(userIds)}) OR course_id IN (${Prisma.join(courseIds)})
      FOR UPDATE`;
    await assertNothingTaken(tx);

    const sharedSessions = await tx.individualSession.findMany({
      where: {
        AND: [
          {
            OR: [
              { studentId: { in: userIds } },
              { tutorId: { in: userIds } },
              { courseId: { in: courseIds } },
            ],
          },
          { OR: [{ studentId: { notIn: userIds } }, { tutorId: { notIn: userIds } }] },
        ],
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    if (sharedSessions.length > 0) {
      const ids = sharedSessions.map((session) => session.id).join(", ");
      stop(`Hay sesiones que también son de otra persona (id: ${ids}).`);
    }

    const sharedOpenSessions = await tx.openSession.findMany({
      where: {
        AND: [
          {
            OR: [
              { tutorId: { in: userIds } },
              { courseId: { in: courseIds } },
              { participants: { some: { studentId: { in: userIds } } } },
            ],
          },
          {
            OR: [
              { tutorId: { notIn: userIds } },
              { participants: { some: { studentId: { notIn: userIds } } } },
            ],
          },
        ],
      },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    if (sharedOpenSessions.length > 0) {
      const ids = sharedOpenSessions.map((session) => session.id).join(", ");
      stop(`Hay tutorías abiertas que también son de otra persona (id: ${ids}).`);
    }
    const ownOpenSessions = { tutorId: { in: userIds } };
    const otherDismissals = await tx.openSessionDismissal.count({
      where: { openSession: ownOpenSessions, userId: { notIn: userIds } },
    });
    if (otherDismissals > 0) stop("Otra persona ocultó una tutoría abierta ficticia.");

    const ownSessions = { studentId: { in: userIds }, tutorId: { in: userIds } };
    const sharedReports = await tx.sessionReport.count({
      where: {
        OR: [
          { reporterId: { in: userIds }, session: { NOT: ownSessions } },
          { reporterId: { notIn: userIds }, session: ownSessions },
          // Ya se sabe que ninguna abierta mezcla personas: basta mirar la sesión.
          { reporterId: { notIn: userIds }, openParticipant: { openSession: ownOpenSessions } },
          {
            reporterId: { in: userIds },
            openParticipant: { openSession: { NOT: ownOpenSessions } },
          },
          // Borrar a quien cerró un reporte cambiaría la fila de ese reporte.
          { reporterId: { notIn: userIds }, resolvedById: { in: userIds } },
        ],
      },
    });
    if (sharedReports > 0) stop("Hay reportes que también involucran a otra persona.");

    const otherTutors = await tx.tutorCourse.count({
      where: { courseId: { in: courseIds }, tutorId: { notIn: userIds } },
    });
    if (otherTutors > 0) stop("Otro tutor ofrece un curso ficticio.");

    const otherCourses = await tx.course.count({
      where: { schoolId: FICTIONAL_SCHOOL.id, id: { notIn: courseIds } },
    });
    if (otherCourses > 0) stop("La escuela ficticia tiene otros cursos.");

    const otherMentors = await tx.mentorAssignment.count({
      where: { addedById: { in: userIds }, email: { notIn: emails } },
    });
    if (otherMentors > 0) stop("Un usuario ficticio designó a otros mentores.");

    await tx.sessionReport.deleteMany({
      where: {
        OR: [{ session: ownSessions }, { openParticipant: { openSession: ownOpenSessions } }],
      },
    });
    await tx.openSessionParticipant.deleteMany({ where: { openSession: ownOpenSessions } });
    // Se lleva en cascada las veces que la ocultaron, solo de usuarios ficticios.
    await tx.openSession.deleteMany({ where: ownOpenSessions });
    await tx.individualSession.deleteMany({ where: ownSessions });
    await deleteTutorSetup(tx);
    // Tablas que identifican por correo, sin clave foránea.
    await tx.mentorAssignment.deleteMany({ where: { email: { in: emails } } });
    await tx.emailVerificationCode.deleteMany({ where: { email: { in: emails } } });
    await tx.passwordResetToken.deleteMany({ where: { email: { in: emails } } });
    await tx.verificationToken.deleteMany({ where: { identifier: { in: emails } } });
    // El resto (logros, tutorías que ocultaron, cuentas, sesiones de Auth.js) se borra en cascada.
    await tx.user.deleteMany({ where: { id: { in: userIds } } });
    await tx.course.deleteMany({ where: { id: { in: courseIds } } });
    await tx.school.deleteMany({ where: { id: FICTIONAL_SCHOOL.id } });
    // El semestre de reserva se queda si alguien más ya lo usa.
    const { count: removedPeriods } = await tx.academicPeriod.deleteMany({
      where: {
        achievementId: FALLBACK_ACHIEVEMENT.id,
        mentors: { none: {} },
        achievement: { users: { none: {} } },
      },
    });
    if (removedPeriods > 0) {
      await tx.achievement.delete({ where: { id: FALLBACK_ACHIEVEMENT.id } });
    }
  }, TRANSACTION_OPTIONS);
}
