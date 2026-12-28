import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import {
  sessionCancelNotificationEmail,
  sessionResponseNotificationEmail,
} from "@/lib/mail";
import {
  acceptSession,
  cancelSession,
  rateSession,
  rejectSession,
  reportSession,
} from "@/actions/sessions-data";

vi.mock("@/lib/db", () => ({
  db: {
    openSession: { findMany: vi.fn() },
    individualSession: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    sessionReport: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    userAchievement: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/mail", () => ({
  sessionCancelNotificationEmail: vi.fn(),
  sessionResponseNotificationEmail: vi.fn(),
}));

const STUDENT = "student-1";
const TUTOR = "tutor-1";
const STRANGER = "stranger-1";

const HOUR = 60 * 60 * 1000;

const buildSession = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  studentId: STUDENT,
  tutorId: TUTOR,
  topic: "Integrales",
  status: "requested",
  sessionDateTime: new Date(Date.now() + 24 * HOUR),
  duration: 60,
  online: false,
  place: "Biblioteca",
  studentRating: null as number | null,
  tutorRating: null as number | null,
  course: { name: "Cálculo I" },
  tutor: { firstname: "Tito", lastname: "Tutor", email: "tito@yachaytech.edu.ec" },
  student: { firstname: "Ana", lastname: "Alumna", email: "ana@yachaytech.edu.ec" },
  ...overrides,
});

const signInAs = (id: string) =>
  vi.mocked(auth).mockResolvedValue({ user: { id } } as any);

/**
 * Simula Postgres: `updateMany` solo cuenta la fila si cumple el `where`.
 * Así las pruebas verifican la condición real que se manda a la base, no
 * solo que se haya llamado.
 */
const mockUpdateManyAgainst = (row: ReturnType<typeof buildSession>) => {
  vi.mocked(db.individualSession.updateMany).mockImplementation((async (args: any) => {
    const where = args.where;
    const matches =
      where.id === row.id &&
      (where.studentId === undefined || where.studentId === row.studentId) &&
      (where.tutorId === undefined || where.tutorId === row.tutorId) &&
      (typeof where.status === "string"
        ? where.status === row.status
        : where.status.in.includes(row.status)) &&
      (where.sessionDateTime?.gt === undefined ||
        row.sessionDateTime > where.sessionDateTime.gt) &&
      (where.sessionDateTime?.lt === undefined ||
        row.sessionDateTime < where.sessionDateTime.lt) &&
      (where.sessionDateTime?.gte === undefined ||
        row.sessionDateTime >= where.sessionDateTime.gte) &&
      (!("studentRating" in where) || where.studentRating === row.studentRating) &&
      (!("tutorRating" in where) || where.tutorRating === row.tutorRating);
    return { count: matches ? 1 : 0 };
  }) as any);
};

describe("Acciones de ciclo de vida de la sesión", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sessionCancelNotificationEmail).mockResolvedValue({ ok: true });
    vi.mocked(sessionResponseNotificationEmail).mockResolvedValue({ ok: true });
    vi.mocked(db.individualSession.findMany).mockResolvedValue([]);
    vi.mocked(db.openSession.findMany).mockResolvedValue([]);
    vi.mocked(db.$transaction).mockImplementation((async (fn: any) =>
      fn({ ...db, $executeRaw: vi.fn() })) as any);
  });

  describe("acceptSession", () => {
    it("debería comprobar el choque y aceptar con el cliente de la transacción, después del candado", async () => {
      signInAs(TUTOR);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(buildSession() as any);
      const calls: string[] = [];
      const step = (name: string, value: unknown) =>
        vi.fn(async () => {
          calls.push(name);
          return value;
        });
      const tx = {
        $executeRaw: step("candado", 1),
        individualSession: {
          findMany: step("choque", []),
          updateMany: step("aceptar", { count: 1 }),
        },
        openSession: { findMany: vi.fn(async () => []) },
      };
      vi.mocked(db.$transaction).mockImplementation((async (fn: any) => {
        const result = await fn(tx);
        calls.push("fin de la transacción");
        return result;
      }) as any);
      vi.mocked(sessionResponseNotificationEmail).mockImplementation(async () => {
        calls.push("correo");
        return { ok: true };
      });

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({ success: "La sesión fue aceptada." });
      expect(calls).toEqual(["candado", "choque", "aceptar", "fin de la transacción", "correo"]);
      const [sql, key] = tx.$executeRaw.mock.calls[0] as any;
      expect(sql.join("?")).toContain("pg_advisory_xact_lock");
      expect(key).toContain(TUTOR);
      expect(db.individualSession.findMany).not.toHaveBeenCalled();
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
    });

    it("debería aceptar una solicitud futura del propio tutor", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({ success: "La sesión fue aceptada." });
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: "accepted", place: "Biblioteca" } })
      );
      expect(sessionResponseNotificationEmail).toHaveBeenCalledOnce();
    });

    it("no debería aceptar una sesión cancelada", async () => {
      signInAs(TUTOR);
      const row = buildSession({ status: "canceled" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({
        error: "La sesión ya no está disponible para esta acción.",
      });
      expect(sessionResponseNotificationEmail).not.toHaveBeenCalled();
    });

    it("no debería aceptar una solicitud vencida o a menos de una hora", async () => {
      signInAs(TUTOR);
      const row = buildSession({ sessionDateTime: new Date(Date.now() + 30 * 60 * 1000) });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toHaveProperty("error");
      expect(sessionResponseNotificationEmail).not.toHaveBeenCalled();
    });

    it("no debería dejar que el estudiante acepte su propia solicitud", async () => {
      signInAs(STUDENT);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(buildSession() as any);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({ error: "No tienes permiso de aceptar esta sesión." });
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
    });

    it("debería guardar el lugar que confirma el tutor en una sesión presencial", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await acceptSession(7, { place: "  Sala de estudio 3  " });

      expect(result).toEqual({ success: "La sesión fue aceptada." });
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: "accepted", place: "Sala de estudio 3" } })
      );
      expect(sessionResponseNotificationEmail).toHaveBeenCalledWith(
        "ana@yachaytech.edu.ec",
        "Tito",
        "Integrales",
        row.sessionDateTime,
        "Ana Alumna",
        "accepted",
        { place: "Sala de estudio 3" },
        [
          {
            filename: "tutoria-7.ics",
            content: expect.stringContaining("LOCATION:Sala de estudio 3"),
          },
        ]
      );
    });

    it("no debería adjuntar el calendario al rechazar", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      await rejectSession(7);

      expect(vi.mocked(sessionResponseNotificationEmail).mock.calls[0][7]).toEqual([]);
    });

    it("no debería aceptar una sesión presencial sin lugar", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await acceptSession(7, { place: " " });

      expect(result).toEqual({ error: "Indica dónde será la tutoría." });
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
    });

    it("debería guardar el enlace de la videollamada en una sesión online", async () => {
      signInAs(TUTOR);
      const row = buildSession({ online: true, place: "Virtual" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await acceptSession(7, { meetingUrl: "https://meet.google.com/abc-defg-hij" });

      expect(result).toEqual({ success: "La sesión fue aceptada." });
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: "accepted", meetingUrl: "https://meet.google.com/abc-defg-hij" },
        })
      );
    });

    it.each(["javascript:alert(1)", "http://meet.google.com/abc", "no es un enlace", ""])(
      "no debería aceptar una sesión online con el enlace %j",
      async (meetingUrl) => {
        signInAs(TUTOR);
        const row = buildSession({ online: true, place: "Virtual" });
        vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
        mockUpdateManyAgainst(row);

        const result = await acceptSession(7, { meetingUrl });

        expect(result).toEqual({ error: "Pega un enlace válido que empiece con https://" });
        expect(db.individualSession.updateMany).not.toHaveBeenCalled();
      }
    );

    it("no debería aceptar una solicitud que se cruza con otra sesión aceptada", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
      // Otra sesión aceptada de 2 h que empieza una hora antes.
      vi.mocked(db.individualSession.findMany).mockResolvedValue([
        {
          tutorId: TUTOR,
          sessionDateTime: new Date(row.sessionDateTime.getTime() - HOUR),
          duration: 120,
        },
      ] as any);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(db.individualSession.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tutorId: { in: [TUTOR] }, status: "accepted" }),
        })
      );
      expect(result).toEqual({
        error:
          "Ya aceptaste otra tutoría que se cruza con este horario. Cancélala o rechaza esta solicitud.",
      });
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
      expect(sessionResponseNotificationEmail).not.toHaveBeenCalled();
    });

    it("debería aceptar una solicitud que empieza justo al terminar otra", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
      vi.mocked(db.individualSession.findMany).mockResolvedValue([
        {
          tutorId: TUTOR,
          sessionDateTime: new Date(row.sessionDateTime.getTime() - HOUR),
          duration: 60,
        },
      ] as any);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({ success: "La sesión fue aceptada." });
    });

    it("debería responder con éxito aunque falle el correo", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
      vi.mocked(sessionResponseNotificationEmail).mockResolvedValue({
        ok: false,
        error: "Límite de envío",
      });

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({ success: "La sesión fue aceptada." });
      expect(console.error).toHaveBeenCalled();
    });
  });

  describe("rejectSession", () => {
    it("debería rechazar una solicitud futura del propio tutor", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await rejectSession(7);

      expect(result).toEqual({ success: "La sesión fue rechazada." });
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: "rejected" } })
      );
    });

    it("debería rechazar aunque haya otra sesión aceptada a la misma hora", async () => {
      signInAs(TUTOR);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
      vi.mocked(db.individualSession.findMany).mockResolvedValue([
        { tutorId: TUTOR, sessionDateTime: row.sessionDateTime, duration: 60 },
      ] as any);

      const result = await rejectSession(7);

      expect(result).toEqual({ success: "La sesión fue rechazada." });
      expect(db.individualSession.findMany).not.toHaveBeenCalled();
    });

    it("no debería rechazar una sesión ya aceptada", async () => {
      signInAs(TUTOR);
      const row = buildSession({ status: "accepted" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await rejectSession(7);

      expect(result).toHaveProperty("error");
    });

    it("no debería dejar que un tercero rechace la sesión", async () => {
      signInAs(STRANGER);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(buildSession() as any);

      const result = await rejectSession(7);

      expect(result).toHaveProperty("error");
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("cancelSession", () => {
    it("debería dejar que el estudiante cancele una solicitud pendiente", async () => {
      signInAs(STUDENT);
      const row = buildSession();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await cancelSession(7);

      expect(result).toEqual({ success: "La sesión fue cancelada." });
      expect(sessionCancelNotificationEmail).toHaveBeenCalledWith(
        "tito@yachaytech.edu.ec",
        "Tito Tutor",
        row.sessionDateTime,
        { courseName: "Cálculo I", canceledBy: "Ana Alumna" }
      );
    });

    it("debería dejar que el tutor cancele una sesión aceptada futura", async () => {
      signInAs(TUTOR);
      const row = buildSession({ status: "accepted" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await cancelSession(7);

      expect(result).toEqual({ success: "La sesión fue cancelada." });
      expect(sessionCancelNotificationEmail).toHaveBeenCalledWith(
        "ana@yachaytech.edu.ec",
        "Ana Alumna",
        row.sessionDateTime,
        { courseName: "Cálculo I", canceledBy: "Tito Tutor" }
      );
    });

    it("no debería dejar que el tutor cancele una solicitud sin responder", async () => {
      signInAs(TUTOR);
      const row = buildSession({ status: "requested" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await cancelSession(7);

      expect(result).toHaveProperty("error");
    });

    it("no debería cancelar una sesión rechazada", async () => {
      signInAs(STUDENT);
      const row = buildSession({ status: "rejected" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await cancelSession(7);

      expect(result).toEqual({
        error: "La sesión ya no está disponible para esta acción.",
      });
      expect(sessionCancelNotificationEmail).not.toHaveBeenCalled();
    });

    it("no debería cancelar una sesión que ya ocurrió", async () => {
      signInAs(STUDENT);
      const row = buildSession({
        status: "accepted",
        sessionDateTime: new Date(Date.now() - HOUR),
      });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await cancelSession(7);

      expect(result).toHaveProperty("error");
    });

    it("no debería dejar que un tercero cancele la sesión", async () => {
      signInAs(STRANGER);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(buildSession() as any);

      const result = await cancelSession(7);

      expect(result).toEqual({ error: "No tienes permiso de cancelar esta sesión." });
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("rateSession", () => {
    const pastAccepted = () =>
      buildSession({ status: "accepted", sessionDateTime: new Date(Date.now() - 2 * HOUR) });

    it("debería guardar la nota del estudiante en una sesión aceptada pasada", async () => {
      signInAs(STUDENT);
      const row = pastAccepted();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
      vi.mocked(db.userAchievement.findFirst).mockResolvedValue(null);

      const result = await rateSession(7, 4.5, "Muy claro");

      expect(result).toEqual({ success: "¡Gracias por calificar la tutoría!" });
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { studentRating: 4.5, studentComment: "Muy claro" },
        })
      );
      expect(db.userAchievement.create).toHaveBeenCalledOnce();
    });

    it("debería guardar la nota en la columna del tutor cuando califica el tutor", async () => {
      signInAs(TUTOR);
      const row = pastAccepted();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
      vi.mocked(db.userAchievement.findFirst).mockResolvedValue({ id: 1 } as any);

      const result = await rateSession(7, 3, undefined);

      expect(result).toHaveProperty("success");
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { tutorRating: 3, tutorComment: undefined } })
      );
    });

    it("no debería calificar dos veces la misma sesión", async () => {
      signInAs(STUDENT);
      const row = { ...pastAccepted(), studentRating: 5 };
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await rateSession(7, 1, undefined);

      expect(result).toEqual({
        error: "Esta sesión ya fue calificada o todavía no se puede calificar.",
      });
      expect(db.userAchievement.create).not.toHaveBeenCalled();
    });

    it("no debería calificar una sesión futura", async () => {
      signInAs(STUDENT);
      const row = buildSession({ status: "accepted" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await rateSession(7, 4, undefined);

      expect(result).toHaveProperty("error");
    });

    it("no debería calificar una sesión cancelada", async () => {
      signInAs(STUDENT);
      const row = { ...pastAccepted(), status: "canceled" };
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);

      const result = await rateSession(7, 4, undefined);

      expect(result).toHaveProperty("error");
    });

    it("debería rechazar una nota fuera de rango sin consultar la base", async () => {
      signInAs(STUDENT);

      const result = await rateSession(7, 9, undefined);

      expect(result).toHaveProperty("error");
      expect(db.individualSession.findUnique).not.toHaveBeenCalled();
    });

    it("no debería dejar que un tercero califique", async () => {
      signInAs(STRANGER);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(pastAccepted() as any);

      const result = await rateSession(7, 4, undefined);

      expect(result).toEqual({ error: "No tienes permiso para calificar esta sesión." });
      expect(db.individualSession.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("reportSession", () => {
    const pastAccepted = () =>
      buildSession({ status: "accepted", sessionDateTime: new Date(Date.now() - 2 * HOUR) });

    it("debería guardar el reporte y dejar la nota propia en 0", async () => {
      signInAs(STUDENT);
      const row = pastAccepted();
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
      mockUpdateManyAgainst(row);

      const result = await reportSession(7, "  No se presentó  ");

      expect(result).toEqual({ success: "Recibimos tu reporte." });
      expect(db.individualSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { studentRating: 0, studentComment: "REPORTED SESSION" },
        })
      );
      expect(db.sessionReport.create).toHaveBeenCalledWith({
        data: { sessionId: 7, reporterId: STUDENT, description: "No se presentó" },
      });
    });

    it("no debería aceptar un segundo reporte de la misma parte", async () => {
      signInAs(STUDENT);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(pastAccepted() as any);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue({ id: 3 } as any);

      const result = await reportSession(7, "Otra vez");

      expect(result).toEqual({ error: "Ya reportaste esta sesión." });
      expect(db.sessionReport.create).not.toHaveBeenCalled();
    });

    it("no debería reportar una sesión que todavía no ocurre", async () => {
      signInAs(TUTOR);
      const row = buildSession({ status: "accepted" });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
      mockUpdateManyAgainst(row);

      const result = await reportSession(7, "Algo");

      expect(result).toEqual({
        error: "Solo puedes reportar una tutoría que ya ocurrió y que no has calificado.",
      });
      expect(db.sessionReport.create).not.toHaveBeenCalled();
    });

    it.each([
      ["el estudiante", STUDENT, { studentRating: 4.5 }],
      ["el tutor", TUTOR, { tutorRating: 3 }],
    ])("no debería pisar la nota si %s ya calificó", async (_parte, userId, rating) => {
      signInAs(userId);
      const row = { ...pastAccepted(), ...rating };
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
      mockUpdateManyAgainst(row);

      const result = await reportSession(7, "Algo");

      expect(result).toEqual({
        error: "Solo puedes reportar una tutoría que ya ocurrió y que no has calificado.",
      });
      expect(db.sessionReport.create).not.toHaveBeenCalled();
    });

    it("debería dejar reportar aunque la otra parte ya haya calificado", async () => {
      signInAs(STUDENT);
      const row = { ...pastAccepted(), tutorRating: 5 };
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
      mockUpdateManyAgainst(row);

      expect(await reportSession(7, "Algo")).toEqual({ success: "Recibimos tu reporte." });
      expect(db.sessionReport.create).toHaveBeenCalled();
    });

    it("no debería reportar una sesión rechazada", async () => {
      signInAs(STUDENT);
      const row = { ...pastAccepted(), status: "rejected" };
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
      mockUpdateManyAgainst(row);

      const result = await reportSession(7, "Algo");

      expect(result).toHaveProperty("error");
      expect(db.sessionReport.create).not.toHaveBeenCalled();
    });

    it("debería rechazar una descripción vacía", async () => {
      signInAs(STUDENT);

      const result = await reportSession(7, "   ");

      expect(result).toEqual({ error: "Describe qué ocurrió en la sesión" });
      expect(db.individualSession.findUnique).not.toHaveBeenCalled();
    });

    it("no debería dejar que un tercero reporte", async () => {
      signInAs(STRANGER);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(pastAccepted() as any);

      const result = await reportSession(7, "Algo");

      expect(result).toEqual({ error: "No tienes permiso para reportar esta sesión." });
      expect(db.$transaction).not.toHaveBeenCalled();
    });
  });

  describe("límites exactos de los plazos", () => {
    const NOW = new Date("2026-12-20T15:00:00.000Z");
    const WINDOW_ERROR =
      "Solo puedes calificar o reportar una tutoría durante los 30 días siguientes.";
    const DAYS_30 = 30 * 24 * HOUR;

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      vi.mocked(db.sessionReport.findFirst).mockResolvedValue(null);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const prepare = (status: string, offsetMs: number, overrides = {}) => {
      const row = buildSession({
        status,
        sessionDateTime: new Date(NOW.getTime() + offsetMs),
        ...overrides,
      });
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(row as any);
      mockUpdateManyAgainst(row);
    };

    it.each([
      ["aceptar", () => acceptSession(7, { place: "Biblioteca" })],
      ["rechazar", () => rejectSession(7)],
    ])("debería dejar %s con más de 1 h, pero no justo a 1 h", async (_accion, respond) => {
      signInAs(TUTOR);
      prepare("requested", HOUR + 1);
      expect(await respond()).toHaveProperty("success");

      prepare("requested", HOUR);
      expect(await respond()).toEqual({
        error: "La sesión ya no está disponible para esta acción.",
      });
    });

    it.each([
      ["calificar", STUDENT, () => rateSession(7, 4, undefined)],
      ["calificar", TUTOR, () => rateSession(7, 4, undefined)],
      ["reportar", STUDENT, () => reportSession(7, "Algo")],
      ["reportar", TUTOR, () => reportSession(7, "Algo")],
    ])("debería dejar %s (%s) justo a los 30 días y no después", async (_accion, user, act) => {
      signInAs(user);
      prepare("accepted", -DAYS_30);
      expect(await act()).toHaveProperty("success");

      vi.mocked(db.sessionReport.create).mockClear();
      prepare("accepted", -DAYS_30 - 1);
      expect(await act()).toEqual({ error: WINDOW_ERROR });
      expect(db.sessionReport.create).not.toHaveBeenCalled();
    });
  });

  describe("validación y sesión", () => {
    it("debería rechazar un id inválido sin consultar la base", async () => {
      signInAs(STUDENT);

      const result = await cancelSession(-3);

      expect(result).toEqual({ error: "Sesión inválida." });
      expect(db.individualSession.findUnique).not.toHaveBeenCalled();
    });

    it("debería devolver error sin sesión iniciada", async () => {
      vi.mocked(auth).mockResolvedValue(null as any);

      const result = await acceptSession(7, { place: "Biblioteca" });

      expect(result).toEqual({
        error: "Debes iniciar sesión para realizar esta acción.",
      });
    });

    it("debería devolver error si la sesión no existe", async () => {
      signInAs(TUTOR);
      vi.mocked(db.individualSession.findUnique).mockResolvedValue(null);

      const result = await rejectSession(7);

      expect(result).toEqual({ error: "Sesión no encontrada." });
    });
  });
});
