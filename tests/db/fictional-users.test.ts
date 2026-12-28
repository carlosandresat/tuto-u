import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it } from "vitest";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { isActiveMentor, resolveSessionPrice } from "@/lib/mentors";
import {
  FICTIONAL_COURSES,
  FICTIONAL_SCHOOL,
  FICTIONAL_USERS,
  createFictionalUsers,
  removeFictionalUsers,
} from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, mentor, student, otherStudent, admin } = FICTIONAL_USERS;
const UNIVERSITY_ID = "univ_yachay";

/** Otra cuenta, que los usuarios ficticios nunca deben tocar. */
const createOutsider = (data: { email?: string; username?: string } = {}) =>
  db.user.create({
    data: {
      id: "ajeno",
      email: "ajeno@example.com",
      username: "ajeno",
      universityId: UNIVERSITY_ID,
      ...data,
    },
  });

const createSession = (studentId: string, tutorId: string, courseId: number) =>
  db.individualSession.create({
    data: {
      studentId,
      tutorId,
      courseId,
      sessionDateTime: bookableStart(),
      duration: 60,
      price: 5,
      online: true,
      topic: "Tema de prueba",
      status: "accepted",
    },
  });

/** Una tutoría abierta con un inscrito. */
const createOpenSession = (tutorId: string, studentId: string, courseId: number) =>
  db.openSession.create({
    data: {
      tutorId,
      courseId,
      startsAt: bookableStart(),
      duration: 60,
      price: 2,
      capacity: 5,
      topic: "Tema de prueba",
      online: false,
      participants: { create: { studentId } },
    },
    include: { participants: true },
  });

/** Un semestre como los que crea /admin: con su logro. */
const realPeriod = () => ({
  year: 2024,
  term: 1,
  startsAt: new Date("2024-01-01"),
  endsAt: new Date("2024-06-01"),
  achievement: {
    create: {
      name: "Mentor 2024-I",
      description: "Logro de prueba",
      tier: "unique",
      imageUrl: "mentor.png",
      isInverted: true,
    },
  },
});

/** Todas las filas de todas las tablas, para comprobar que nada cambió. */
const snapshot = async () => {
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`;
  const contents: Record<string, unknown> = {};
  for (const { name } of tables) {
    contents[name] = await db.$queryRawUnsafe(
      `SELECT to_jsonb(t)::text AS row FROM ${name} t ORDER BY 1`
    );
  }
  return contents;
};

beforeEach(resetDatabase);

describe("crear los usuarios ficticios", () => {
  it("debería dar a cada uno el rol que decide la app", async () => {
    expect(await isActiveMentor(mentor.id)).toBe(true);
    expect(await isActiveMentor(tutor.id)).toBe(false);

    const courseId = FICTIONAL_COURSES.leveling.id;
    expect(await resolveSessionPrice({ tutorId: mentor.id, courseId, duration: 60 })).toEqual({
      price: 0,
    });
    const paid = await resolveSessionPrice({ tutorId: tutor.id, courseId, duration: 60 });
    expect("price" in paid && Number(paid.price)).toBe(5);

    signInAs(admin);
    await expect(requireAdmin()).resolves.toEqual({ userId: admin.id, email: admin.email });
    signInAs(student);
    await expect(requireAdmin()).rejects.toThrow("not an admin");
  });

  it("debería ser idempotente y conservar las sesiones", async () => {
    await createSession(student.id, tutor.id, FICTIONAL_COURSES.regular.id);
    const count = async () => [
      await db.user.count(),
      await db.course.count(),
      await db.userPricingConfiguration.count(),
      await db.tutorCourse.count(),
      await db.tutorAvailability.count(),
      await db.mentorAssignment.count(),
      await db.academicPeriod.count(),
      await db.individualSession.count(),
    ];
    const before = await count();

    await createFictionalUsers();

    expect(await count()).toEqual(before);
  });

  it("debería dejar sin suspensión una cuenta suspendida", async () => {
    await db.user.update({
      where: { id: tutor.id },
      data: { suspendedAt: new Date(), suspendedUntil: new Date(), suspensionReason: "Prueba" },
    });

    await createFictionalUsers();

    expect(await db.user.findUnique({ where: { id: tutor.id } })).toMatchObject({
      suspendedAt: null,
      suspendedUntil: null,
      suspensionReason: null,
    });
  });

  it("debería usar el semestre activo si ya hay uno, sin crear otro", async () => {
    await removeFictionalUsers();
    const period = await db.academicPeriod.create({
      data: realPeriod(),
    });

    await createFictionalUsers();

    expect(await db.academicPeriod.count()).toBe(1);
    expect(await db.mentorAssignment.findMany({ select: { periodId: true } })).toEqual([
      { periodId: period.id },
    ]);
  });

  it.each([
    ["correo", { email: "Ficticio.Tutor@yachaytech.edu.ec" }],
    ["username", { username: tutor.username }],
  ])("debería detenerse sin cambios si el %s es de otra cuenta", async (_, data) => {
    await removeFictionalUsers();
    await createOutsider(data);
    const before = await snapshot();

    await expect(createFictionalUsers()).rejects.toThrow("ya pertenece a otra cuenta");
    await expect(removeFictionalUsers()).rejects.toThrow("ya pertenece a otra cuenta");

    expect(await snapshot()).toEqual(before);
  });
});

describe("borrar los usuarios ficticios", () => {
  it("debería borrar lo suyo, con sesiones y reportes, y dejar intacto lo ajeno", async () => {
    await removeFictionalUsers();
    await createOutsider();
    const school = await db.school.create({ data: { name: "Otra escuela", code: "OTRA" } });
    const course = await db.course.create({ data: { name: "Otro curso", schoolId: school.id } });
    await db.tutorCourse.create({ data: { tutorId: "ajeno", courseId: course.id } });
    await db.academicPeriod.create({
      data: {
        ...realPeriod(),
        mentors: { create: { email: "ajeno@example.com" } },
      },
    });
    const before = await snapshot();

    await createFictionalUsers();
    // Una sesión entre ficticios, aunque sea de un curso real, es solo de ellos.
    const session = await createSession(student.id, tutor.id, course.id);
    await db.sessionReport.create({
      data: { sessionId: session.id, reporterId: student.id, description: "Reporte de prueba" },
    });
    const open = await createOpenSession(tutor.id, student.id, course.id);
    await db.sessionReport.create({
      data: {
        openParticipantId: open.participants[0].id,
        reporterId: tutor.id,
        description: "Reporte de prueba",
      },
    });
    await db.openSessionDismissal.create({
      data: { userId: otherStudent.id, openSessionId: open.id },
    });
    await db.passwordResetToken.create({
      data: { email: tutor.email, token: "token-de-prueba", expires: new Date() },
    });

    await removeFictionalUsers();

    expect(await snapshot()).toEqual(before);
    // Borrar dos veces no es un error.
    await expect(removeFictionalUsers()).resolves.toBeUndefined();
  });

  it.each<[string, () => Promise<unknown>, string]>([
    [
      "hay una sesión con otra persona",
      () => createSession("ajeno", tutor.id, FICTIONAL_COURSES.regular.id),
      "sesiones que también son de otra persona (id: 1)",
    ],
    [
      "otro tutor da un curso ficticio",
      () =>
        db.tutorCourse.create({
          data: { tutorId: "ajeno", courseId: FICTIONAL_COURSES.regular.id },
        }),
      "Otro tutor ofrece un curso ficticio",
    ],
    [
      "la escuela ficticia tiene otro curso",
      () => db.course.create({ data: { name: "Otro curso", schoolId: FICTIONAL_SCHOOL.id } }),
      "La escuela ficticia tiene otros cursos",
    ],
    [
      "un usuario ficticio designó a otro mentor",
      async () => {
        const { id } = await db.academicPeriod.findFirstOrThrow();
        await db.mentorAssignment.create({
          data: { email: "ajeno@example.com", periodId: id, addedById: admin.id },
        });
      },
      "designó a otros mentores",
    ],
    [
      "otra persona reportó una sesión entre ficticios",
      async () => {
        const { id } = await createSession(
          otherStudent.id,
          tutor.id,
          FICTIONAL_COURSES.regular.id
        );
        await db.sessionReport.create({
          data: { sessionId: id, reporterId: "ajeno", description: "Reporte de prueba" },
        });
      },
      "reportes que también involucran a otra persona",
    ],
    [
      "un usuario ficticio cerró un reporte ajeno",
      async () => {
        const school = await db.school.create({ data: { name: "Otra escuela", code: "OTRA" } });
        const course = await db.course.create({
          data: { name: "Otro curso", schoolId: school.id },
        });
        const { id } = await createSession("ajeno", "ajeno", course.id);
        await db.sessionReport.create({
          data: {
            sessionId: id,
            reporterId: "ajeno",
            description: "Reporte de prueba",
            status: "resolved",
            resolvedById: admin.id,
          },
        });
      },
      "reportes que también involucran a otra persona",
    ],
    [
      "otra persona se unió a una tutoría abierta ficticia",
      () => createOpenSession(tutor.id, "ajeno", FICTIONAL_COURSES.regular.id),
      "tutorías abiertas que también son de otra persona (id: 1)",
    ],
    [
      "un usuario ficticio se unió a la tutoría abierta de otra persona",
      () => createOpenSession("ajeno", student.id, FICTIONAL_COURSES.regular.id),
      "tutorías abiertas que también son de otra persona (id: 1)",
    ],
    [
      "otra persona ocultó una tutoría abierta ficticia",
      async () => {
        const { id } = await createOpenSession(
          tutor.id,
          student.id,
          FICTIONAL_COURSES.regular.id
        );
        await db.openSessionDismissal.create({ data: { userId: "ajeno", openSessionId: id } });
      },
      "Otra persona ocultó una tutoría abierta ficticia",
    ],
  ])("debería detenerse sin cambios si %s", async (_, arrange, message) => {
    await createOutsider();
    await arrange();
    const before = await snapshot();

    await expect(removeFictionalUsers()).rejects.toThrow(message);

    expect(await snapshot()).toEqual(before);
  });
});

describe("comando pnpm test:users", () => {
  // El comando real, en otro proceso, con archivos .env temporales.
  const runCli = async (command: string, productionUrl: string) => {
    const envDir = await fs.mkdtemp(path.join(os.tmpdir(), "tuto-u-cli-"));
    try {
      const localUrl = process.env.POSTGRES_PRISMA_URL;
      await fs.writeFile(path.join(envDir, ".env.local"), `POSTGRES_PRISMA_URL=${localUrl}\n`);
      await fs.writeFile(path.join(envDir, ".env"), `POSTGRES_PRISMA_URL=${productionUrl}\n`);
      const cli = pathToFileURL(path.resolve("tests/db/fictional-users-cli.mjs")).href;
      const script = `
        const { runCli } = await import(${JSON.stringify(cli)});
        await runCli(${JSON.stringify({
          args: [command, "--neon-dev"],
          password: "clave-ficticia",
          envDir,
        })});
        process.exit(0);`;
      return await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script]);
    } finally {
      await fs.rm(envDir, { recursive: true, force: true });
    }
  };

  it("debería crear y borrar los usuarios", async () => {
    await removeFictionalUsers();
    const production = "postgresql://u:p@produccion.example.com/db";

    await runCli("create", production);
    const created = await db.user.findUniqueOrThrow({ where: { id: tutor.id } });
    expect(await bcrypt.compare("clave-ficticia", created.password ?? "")).toBe(true);

    await runCli("remove", production);
    expect(await db.user.count()).toBe(0);
  }, 90_000);

  it("debería negarse si .env.local apunta al servidor de .env", async () => {
    const before = await snapshot();

    await expect(runCli("remove", "postgresql://u:p@127.0.0.1/db")).rejects.toThrow(
      "mismo servidor que .env"
    );

    expect(await snapshot()).toEqual(before);
  });
});
