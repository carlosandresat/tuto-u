import { vi, describe, it, expect, beforeEach } from "vitest";
import { getReports, getReportCount } from "@/data/admin-reports";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";

// Admin gating ya está cubierto por admin.test.ts. Aquí solo nos interesa que cada
// función efectivamente llame a requireAdmin() antes de tocar la base.
vi.mock("@/lib/admin", () => ({
  requireAdmin: vi.fn(),
  getAdminEmailSet: () => new Set(["admin@yachaytech.edu.ec"]),
}));

vi.mock("@/lib/db", () => {
  return {
    db: {
      deletedAccountContact: { deleteMany: vi.fn() },
      sessionReport: {
        findMany: vi.fn(),
        count: vi.fn(),
      },
    },
  };
});

describe("data/admin-reports", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue({
      userId: "admin1",
      email: "admin@yachaytech.edu.ec",
    });
  });

  describe("getReports", () => {
    it("debería rechazar cuando requireAdmin lanza una excepción", async () => {
      vi.mocked(requireAdmin).mockRejectedValue(new Error("Unauthorized"));

      await expect(getReports()).rejects.toThrow();
      expect(db.sessionReport.findMany).not.toHaveBeenCalled();
    });

    it("debería consultar con requireAdmin resuelto e incluir contexto de sesión y ambas partes", async () => {
      vi.mocked(db.sessionReport.findMany).mockResolvedValue([]);

      await getReports();

      expect(requireAdmin).toHaveBeenCalled();
      expect(db.sessionReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { createdAt: "desc" },
          include: expect.objectContaining({
            reporter: expect.any(Object),
            session: expect.any(Object),
          }),
        })
      );
    });

    it("debería identificar a la contraparte como el tutor cuando el reportero es el estudiante", async () => {
      const createdAt = new Date("2026-01-05T00:00:00Z");
      vi.mocked(db.sessionReport.findMany).mockResolvedValue([
        {
          id: 1,
          description: "No se presentó a la tutoría",
          createdAt,
          reporterId: "student1",
          sessionId: 10,
          status: "dismissed",
          resolvedAt: createdAt,
          resolvedBy: { firstname: "Eva", lastname: "Mora" },
          adminNotes: "Sin pruebas",
          reporter: {
            id: "student1",
            firstname: "Ana",
            lastname: "Pérez",
            email: "ana@yachaytech.edu.ec",
            whatsapp: "0999999999",
          },
          session: {
            id: 10,
            sessionDateTime: createdAt,
            topic: "Derivadas",
            status: "accepted",
            course: { name: "Cálculo I" },
            student: {
              id: "student1",
              firstname: "Ana",
              lastname: "Pérez",
              email: "ana@yachaytech.edu.ec",
              whatsapp: "0999999999",
            },
            tutor: {
              id: "tutor1",
              firstname: "Luis",
              lastname: "Gómez",
              email: "luis@yachaytech.edu.ec",
              whatsapp: "0988888888",
              suspendedAt: createdAt,
              suspendedUntil: null,
              suspensionReason: "Acoso",
              openSessions: [
                {
                  id: 5,
                  startsAt: createdAt,
                  course: { name: "Física 1" },
                  _count: { participants: 3 },
                },
              ],
            },
          },
        },
      ] as any);

      const result = await getReports();

      expect(result).toEqual([
        {
          reportId: 1,
          description: "No se presentó a la tutoría",
          createdAt,
          reporterFullname: "Ana Pérez",
          reporterEmail: "ana@yachaytech.edu.ec",
          reporterWhatsapp: "0999999999",
          counterpartFullname: "Luis Gómez",
          counterpartEmail: "luis@yachaytech.edu.ec",
          counterpartWhatsapp: "0988888888",
          isOpenSession: false,
          sessionId: 10,
          sessionDateTime: createdAt,
          sessionTopic: "Derivadas",
          sessionCourse: "Cálculo I",
          sessionStatus: "accepted",
          reporterAccount: {
            id: "student1",
            name: "Ana Pérez",
            email: "ana@yachaytech.edu.ec",
            suspension: null,
            openSessions: [],
            suspensionBlocker: null,
          },
          counterpartAccount: {
            id: "tutor1",
            name: "Luis Gómez",
            email: "luis@yachaytech.edu.ec",
            suspension: { since: createdAt, until: null, reason: "Acoso" },
            openSessions: [
              { id: 5, courseName: "Física 1", startsAt: createdAt, attendeeCount: 3 },
            ],
            suspensionBlocker: null,
          },
          status: "dismissed",
          resolvedAt: createdAt,
          resolvedByFullname: "Eva Mora",
          adminNotes: "Sin pruebas",
        },
      ]);
    });

    it("debería identificar a la contraparte como el estudiante cuando el reportero es el tutor", async () => {
      const createdAt = new Date("2026-01-05T00:00:00Z");
      vi.mocked(db.sessionReport.findMany).mockResolvedValue([
        {
          id: 2,
          description: "Conducta inapropiada",
          createdAt,
          reporterId: "tutor1",
          sessionId: 11,
          reporter: {
            firstname: "Luis",
            lastname: "Gómez",
            email: "luis@yachaytech.edu.ec",
            whatsapp: "0988888888",
          },
          session: {
            sessionDateTime: createdAt,
            topic: "Álgebra",
            status: "accepted",
            course: { name: "Álgebra Lineal" },
            student: {
              id: "student2",
              firstname: "Ana",
              lastname: "Pérez",
              email: "ana@yachaytech.edu.ec",
              whatsapp: "0999999999",
            },
            tutor: {
              id: "tutor1",
              firstname: "Luis",
              lastname: "Gómez",
              email: "luis@yachaytech.edu.ec",
              whatsapp: "0988888888",
            },
          },
        },
      ] as any);

      const result = await getReports();

      expect(result[0].counterpartFullname).toBe("Ana Pérez");
      expect(result[0].counterpartEmail).toBe("ana@yachaytech.edu.ec");
    });

    it("debería mostrar el reporte de una inscripción en una tutoría abierta", async () => {
      const startsAt = new Date("2027-02-20T15:00:00Z");
      const ana = { id: "student1", firstname: "Ana", lastname: "Pérez", email: "ana@yachaytech.edu.ec", whatsapp: null };
      const luis = { id: "tutor1", firstname: "Luis", lastname: "Gómez", email: "luis@yachaytech.edu.ec", whatsapp: null };
      const openParticipant = {
        student: ana,
        openSession: { id: 5, startsAt, topic: "Límites", status: "published", course: { name: "Cálculo 1" }, tutor: luis },
      };
      const report = { description: "x", createdAt: startsAt, sessionId: null, session: null, openParticipant };
      vi.mocked(db.sessionReport.findMany).mockResolvedValue([
        { ...report, id: 4, reporterId: "student1", reporter: ana },
        { ...report, id: 5, reporterId: "tutor1", reporter: luis },
      ] as any);

      const [byStudent, byTutor] = await getReports();

      expect(byStudent).toMatchObject({
        isOpenSession: true,
        sessionId: 5,
        sessionDateTime: startsAt,
        sessionCourse: "Cálculo 1",
        counterpartFullname: "Luis Gómez",
      });
      expect(byTutor.counterpartFullname).toBe("Ana Pérez");
    });

    it("debería mostrar el contacto conservado cuando la contraparte eliminó su cuenta", async () => {
      const createdAt = new Date("2026-01-05T00:00:00Z");
      const deleted = { firstname: "Cuenta", lastname: "eliminada", email: null, whatsapp: null };
      vi.mocked(db.sessionReport.findMany).mockResolvedValue([
        {
          id: 3,
          description: "x",
          createdAt,
          reporterId: "student1",
          sessionId: 12,
          reporter: { firstname: "Ana", lastname: "Pérez", email: "ana@yachaytech.edu.ec", whatsapp: null },
          session: {
            sessionDateTime: createdAt,
            topic: "x",
            status: "accepted",
            course: { name: "x" },
            student: { id: "student1" },
            tutor: {
              ...deleted,
              id: "tutor1",
              retainedContact: { fullname: "Luis Gómez", email: "luis@yachaytech.edu.ec" },
            },
          },
        },
      ] as any);

      const [report] = await getReports();

      expect(report.counterpartFullname).toBe("Luis Gómez (cuenta eliminada)");
      expect(report.counterpartEmail).toBe("luis@yachaytech.edu.ec");
      // Los vencidos se borran antes de leer.
      expect(db.deletedAccountContact.deleteMany).toHaveBeenCalled();
    });

    it("debería poner primero los abiertos y luego los cerrados, el último cierre arriba", async () => {
      const person = { id: "u1", firstname: "Ana", lastname: "Pérez", email: null, whatsapp: null };
      const session = { student: person, tutor: person, course: { name: "x" } };
      const row = (id: number, status: string, resolvedAt: string | null) => ({
        id,
        status,
        resolvedAt: resolvedAt && new Date(resolvedAt),
        resolvedBy: null,
        reporterId: "u1",
        reporter: person,
        session,
      });
      vi.mocked(db.sessionReport.findMany).mockResolvedValue([
        row(5, "resolved", "2026-01-05"),
        row(4, "open", null),
        row(3, "dismissed", "2026-01-09"),
        row(2, "open", null),
      ] as any);

      expect((await getReports()).map((report) => report.reportId)).toEqual([4, 2, 3, 5]);
    });

    it("debería lanzar un error genérico si la consulta a la base falla", async () => {
      vi.mocked(db.sessionReport.findMany).mockRejectedValue(new Error("DB down"));

      await expect(getReports()).rejects.toThrow("Unable to fetch session reports.");
    });
  });

  describe("getReportCount", () => {
    it("debería rechazar cuando requireAdmin lanza una excepción", async () => {
      vi.mocked(requireAdmin).mockRejectedValue(new Error("Unauthorized"));

      await expect(getReportCount()).rejects.toThrow();
      expect(db.sessionReport.count).not.toHaveBeenCalled();
    });

    it("debería devolver el conteo total de reportes tras pasar requireAdmin", async () => {
      vi.mocked(db.sessionReport.count).mockResolvedValue(7);

      const result = await getReportCount();

      expect(requireAdmin).toHaveBeenCalled();
      expect(result).toBe(7);
    });
  });
});
