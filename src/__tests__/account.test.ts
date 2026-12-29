import { vi, describe, it, expect, beforeEach } from "vitest";
import bcrypt from "bcryptjs";

vi.mock("@/auth", () => ({
  auth: vi.fn(),
  signOut: vi.fn(async ({ redirectTo }: { redirectTo: string }) => {
    throw new Error(`REDIRECT ${redirectTo}`);
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-real-ip": "203.0.113.7" })),
}));
vi.mock("@/lib/login-throttle", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login-throttle")>()),
  reserveLoginAttempt: vi.fn(),
  releaseLoginAttempt: vi.fn(),
}));
vi.mock("@vercel/blob", () => ({ del: vi.fn() }));
vi.mock("@/lib/mail", () => ({ sessionCancelNotificationEmail: vi.fn() }));
vi.mock("@/lib/open-session-mail", () => ({ sendOpenSessionCanceledEmails: vi.fn() }));
vi.mock("@/data/ratings", () => ({ getTutorRatingSummaries: vi.fn() }));
vi.mock("@/lib/db", () => {
  const many = () => ({ deleteMany: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() });
  const db: any = {
    user: { findUnique: vi.fn(), updateMany: vi.fn() },
    individualSession: many(),
    openSession: many(),
    openSessionParticipant: many(),
    openSessionDismissal: many(),
    sessionReport: { findFirst: vi.fn() },
    deletedAccountContact: { create: vi.fn(), deleteMany: vi.fn() },
    account: many(),
    session: many(),
    userPricingConfiguration: many(),
    tutorCourse: many(),
    tutorAvailability: many(),
    courseFollow: many(),
    userAchievement: many(),
    mentorAssignment: many(),
    emailVerificationCode: many(),
    passwordResetToken: many(),
    verificationToken: many(),
  };
  db.$executeRaw = vi.fn();
  db.$transaction = vi.fn((run: any) => run(db));
  return { db };
});

import { del } from "@vercel/blob";
import { auth, signOut } from "@/auth";
import { db } from "@/lib/db";
import { deleteAccount } from "@/actions/account";
import { getAccountExport } from "@/data/account-export";
import { getTutorRatingSummaries } from "@/data/ratings";
import { deleteProfilePicture } from "@/lib/account-deletion";
import {
  LOGIN_BLOCKED_MESSAGE,
  releaseLoginAttempt,
  reserveLoginAttempt,
} from "@/lib/login-throttle";
import { sessionCancelNotificationEmail } from "@/lib/mail";
import { sendOpenSessionCanceledEmails } from "@/lib/open-session-mail";

const PASSWORD = "secreta123";
const ana = {
  firstname: "Ana",
  lastname: "Pérez",
  email: "ana@yachaytech.edu.ec",
  image: null,
  suspendedAt: null,
  suspendedUntil: null,
  password: bcrypt.hashSync(PASSWORD, 4),
};
const upcoming = {
  studentId: "ana",
  sessionDateTime: new Date("2030-01-01T15:00:00Z"),
  course: { name: "Cálculo 1" },
  student: { firstname: "Cuenta", lastname: "eliminada", email: null },
  tutor: { firstname: "Luis", lastname: "Gómez", email: "luis@yachaytech.edu.ec" },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "ana" } } as any);
  vi.mocked(reserveLoginAttempt).mockResolvedValue(true);
  vi.mocked(db.user.findUnique).mockResolvedValue(ana as any);
  vi.mocked(db.user.updateMany).mockResolvedValue({ count: 1 });
  vi.mocked(db.individualSession.findMany).mockResolvedValue([upcoming] as any);
  vi.mocked(db.openSession.findMany).mockResolvedValue([]);
  vi.mocked(db.openSessionParticipant.findMany).mockResolvedValue([]);
  vi.mocked(sendOpenSessionCanceledEmails).mockResolvedValue({ ok: true });
  vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
  vi.mocked(sessionCancelNotificationEmail).mockResolvedValue({ ok: true });
});

describe("actions/account - deleteAccount", () => {
  it("debería rechazar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    expect(await deleteAccount({ password: PASSWORD })).toHaveProperty("error");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it.each([["incorrecta"], [""]])("NO debería borrar nada con la contraseña '%s'", async (password) => {
    expect(await deleteAccount({ password })).toHaveProperty("error");
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("NO debería comparar la contraseña ni borrar nada con demasiados intentos", async () => {
    vi.mocked(reserveLoginAttempt).mockResolvedValue(false);
    const compare = vi.spyOn(bcrypt, "compare");

    // Ni siquiera con la contraseña correcta: si no, el bloqueo la revelaría.
    expect(await deleteAccount({ password: PASSWORD })).toEqual({ error: LOGIN_BLOCKED_MESSAGE });

    expect(compare).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    compare.mockRestore();
  });

  it("debería contar cada intento y liberarlo solo si la contraseña es correcta", async () => {
    await deleteAccount({ password: "incorrecta" });
    expect(reserveLoginAttempt).toHaveBeenCalledWith("delete", ana.email, "203.0.113.7");
    expect(releaseLoginAttempt).not.toHaveBeenCalled();

    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow("REDIRECT");
    expect(reserveLoginAttempt).toHaveBeenCalledTimes(2);
    expect(releaseLoginAttempt).toHaveBeenCalledWith("delete", ana.email, "203.0.113.7");
  });

  it("debería anonimizar la cuenta de la sesión, cancelar, avisar y cerrar la sesión", async () => {
    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow(
      "REDIRECT /account-deleted"
    );

    expect(db.user.updateMany).toHaveBeenCalledWith({
      where: { id: "ana", deletedAt: null },
      data: expect.objectContaining({
        deletedAt: expect.any(Date),
        email: null,
        password: null,
        whatsapp: null,
        role: "USER",
      }),
    });
    expect(db.individualSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "canceled" } })
    );
    // El aviso lleva el nombre real, no "Cuenta eliminada".
    expect(sessionCancelNotificationEmail).toHaveBeenCalledWith(
      "luis@yachaytech.edu.ec",
      "Luis Gómez",
      upcoming.sessionDateTime,
      { courseName: "Cálculo 1", canceledBy: "Ana Pérez" }
    );
  });

  it("debería conservar nombre y correo solo si hubo un reporte reciente", async () => {
    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow("REDIRECT");
    expect(db.deletedAccountContact.create).not.toHaveBeenCalled();

    vi.mocked(db.sessionReport.findFirst).mockResolvedValue({ id: 1 } as any);
    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow("REDIRECT");
    expect(db.deletedAccountContact.create).toHaveBeenCalledWith({
      data: { userId: "ana", fullname: "Ana Pérez", email: ana.email, expiresAt: expect.any(Date) },
    });
  });

  it("debería devolver un error y mantener la sesión si falla la transacción", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(db.$transaction).mockRejectedValueOnce(new Error("db caída"));

    expect(await deleteAccount({ password: PASSWORD })).toHaveProperty("error");
    expect(signOut).not.toHaveBeenCalled();
    expect(sessionCancelNotificationEmail).not.toHaveBeenCalled();
  });

  it("debería cerrar la sesión aunque falle el aviso de cancelación", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(sessionCancelNotificationEmail).mockResolvedValue({ ok: false, error: "x" });

    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow("REDIRECT");
  });
});

describe("actions/account - tutorías abiertas y suspensión", () => {
  const taught = (id: number) => ({
    id,
    startsAt: new Date("2030-01-02T15:00:00Z"),
    course: { name: "Física 1" },
    participants: [
      { student: { firstname: "Eva", lastname: "Ruiz", email: "eva@yachaytech.edu.ec" } },
      { student: { firstname: "Cuenta", lastname: "eliminada", email: null } },
    ],
  });

  it("debería avisar a los inscritos con el nombre real y sin un motivo", async () => {
    vi.mocked(db.openSession.findMany).mockResolvedValue([taught(7)] as any);

    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow("REDIRECT");

    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledExactlyOnceWith(
      [{ email: "eva@yachaytech.edu.ec", name: "Eva Ruiz" }],
      {
        id: 7,
        courseName: "Física 1",
        tutorName: "Ana Pérez",
        startsAt: taught(7).startsAt,
        reason: null,
        canceledBy: "tutor",
      }
    );
  });

  it("debería terminar y seguir avisando aunque falle un aviso", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(db.openSession.findMany).mockResolvedValue([taught(7), taught(8)] as any);
    vi.mocked(sendOpenSessionCanceledEmails).mockRejectedValueOnce(new Error("plantilla"));

    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow(
      "REDIRECT /account-deleted"
    );
    expect(sendOpenSessionCanceledEmails).toHaveBeenCalledTimes(2);
  });

  it("NO debería avisar a nadie si falla la transacción", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(db.openSession.findMany).mockResolvedValue([taught(7)] as any);
    vi.mocked(db.verificationToken.deleteMany).mockRejectedValueOnce(new Error("db caída"));

    expect(await deleteAccount({ password: PASSWORD })).toHaveProperty("error");
    expect(sendOpenSessionCanceledEmails).not.toHaveBeenCalled();
  });

  it.each([
    ["sin fecha final", null],
    ["vigente", new Date("2999-01-01T00:00:00Z")],
  ])("NO debería eliminar una cuenta con una suspensión %s", async (_, suspendedUntil) => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(db.user.findUnique).mockResolvedValue({
      ...ana,
      suspendedAt: new Date("2026-01-01T00:00:00Z"),
      suspendedUntil,
    } as any);

    expect(await deleteAccount({ password: PASSWORD })).toHaveProperty("error");
    expect(db.user.updateMany).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("debería eliminar una cuenta con una suspensión vencida, y borrar su motivo", async () => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      ...ana,
      suspendedAt: new Date("2026-01-01T00:00:00Z"),
      suspendedUntil: new Date("2026-01-02T00:00:00Z"),
    } as any);

    await expect(deleteAccount({ password: PASSWORD })).rejects.toThrow("REDIRECT");
    expect(db.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          suspendedAt: null,
          suspendedUntil: null,
          suspensionReason: null,
        }),
      })
    );
  });
});

describe("lib/account-deletion - deleteProfilePicture", () => {
  it("debería borrar la foto solo en producción", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("VERCEL_ENV", "preview");
    await deleteProfilePicture("ana.jpg");
    expect(del).not.toHaveBeenCalled();

    vi.stubEnv("VERCEL_ENV", "production");
    await deleteProfilePicture("ana.jpg");
    expect(del).toHaveBeenCalledWith(expect.stringMatching(/\/profile-pictures\/ana\.jpg$/));
    vi.unstubAllEnvs();
  });
});

describe("data/account-export - getAccountExport", () => {
  const session = (over: object) => ({
    id: 1,
    studentId: "ana",
    sessionDateTime: new Date("2026-01-01T15:00:00Z"),
    createdAt: new Date("2025-12-30T15:00:00Z"),
    duration: 60,
    price: 5,
    online: true,
    place: "Virtual",
    meetingUrl: "https://meet.example/x",
    topic: "Derivadas",
    status: "accepted",
    studentRating: 5,
    studentComment: "mi comentario",
    tutorRating: 1,
    tutorComment: "comentario ajeno",
    course: { name: "Cálculo 1" },
    student: { firstname: "Ana", lastname: "Pérez" },
    tutor: { firstname: "Luis", lastname: "Gómez" },
    ...over,
  });

  beforeEach(() => {
    vi.mocked(db.user.findUnique).mockResolvedValue({
      ...ana,
      university: { name: "Yachay Tech" },
      tutor_pricing: [],
      tutorCourses: [],
      courseFollows: [
        { createdAt: new Date("2026-12-26T15:00:00Z"), course: { name: "Cálculo 1" } },
      ],
      availabilities: [
        { dayOfWeek: 1, timeSlot: 4 }, // domingo 23:00 en Ecuador
        { dayOfWeek: 1, timeSlot: 3 }, // domingo 22:00
        { dayOfWeek: 3, timeSlot: 0 }, // martes 19:00
        { dayOfWeek: 2, timeSlot: 13 }, // martes 08:00
        { dayOfWeek: 2, timeSlot: 14 }, // martes 09:00
      ],
      userAchievements: [],
      reports: [],
      openDismissals: [],
    } as any);
    vi.mocked(db.mentorAssignment.findMany).mockResolvedValue([]);
    vi.mocked(getTutorRatingSummaries).mockResolvedValue(new Map());
    vi.mocked(db.individualSession.findMany).mockResolvedValue([
      session({}),
      session({ id: 2, status: "canceled" }),
    ] as any);
  });

  it("debería lanzar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);
    await expect(getAccountExport()).rejects.toThrow("Unauthorized");
  });

  it("debería incluir lo propio y omitir la contraseña y lo que dejó la otra persona", async () => {
    const data = await getAccountExport();

    expect(data.cuenta.correo).toBe(ana.email);
    expect(data.materiasQueSigues).toEqual([
      { materia: "Cálculo 1", desde: new Date("2026-12-26T15:00:00Z") },
    ]);
    expect(data.tutorias[0]).toMatchObject({
      tuPapel: "estudiante",
      otraPersona: "Luis Gómez",
      tuCalificacion: 5,
      tuComentario: "mi comentario",
      enlace: "https://meet.example/x",
    });
    expect(data.tutorias[1].enlace).toBeNull();

    const json = JSON.stringify(data);
    expect(json).not.toContain("comentario ajeno");
    expect(json).not.toContain(ana.password);
  });

  it("debería dar los horarios en hora de Ecuador, con las horas seguidas unidas", async () => {
    expect((await getAccountExport()).tutor.horarios).toEqual([
      { dia: "martes", desde: "08:00", hasta: "10:00" },
      { dia: "martes", desde: "19:00", hasta: "20:00" },
      { dia: "domingo", desde: "22:00", hasta: "24:00" },
    ]);
  });
});
