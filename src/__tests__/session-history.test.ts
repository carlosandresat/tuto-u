import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { historyHref } from "@/components/session-history/history-filters";
import { HISTORY_PAGE_SIZE, getSessionHistory, parseHistoryFilters } from "@/data/session-history";
import { db } from "@/lib/db";

vi.mock("@/lib/db", () => ({
  db: {
    individualSession: { count: vi.fn(), findMany: vi.fn() },
    openSession: { count: vi.fn(), findMany: vi.fn() },
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

const NOW = new Date("2026-12-20T15:00:00.000Z");
const DAYS_30_AGO = new Date("2026-11-20T15:00:00.000Z");
const ALL = { role: null, result: null, page: 1 };

// Incluye a propósito lo que la consulta no pide: la respuesta no debe copiarlo.
const person = (firstname: string, lastname: string) => ({
  firstname,
  lastname,
  email: `${firstname}@yachaytech.edu.ec`,
  whatsapp: "+593999999999",
});

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  studentId: "ana",
  tutorId: "tito",
  status: "accepted",
  sessionDateTime: new Date("2026-12-18T15:00:00.000Z"),
  duration: 90,
  price: "7.50",
  online: true,
  place: "Biblioteca",
  meetingUrl: "https://meet.google.com/abc-defg-hij",
  studentRating: null,
  studentComment: "comentario del estudiante",
  tutorRating: null,
  tutorComment: "comentario del tutor",
  course: { name: "Cálculo 1" },
  student: person("Ana", "Pérez"),
  tutor: person("Tito", "Tutor"),
  reports: [],
  ...overrides,
});

const mockRows = (...rows: ReturnType<typeof row>[]) => {
  vi.mocked(db.individualSession.count).mockResolvedValue(rows.length);
  vi.mocked(db.individualSession.findMany).mockResolvedValue(rows as any);
};

const openRow = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  tutorId: "tito",
  status: "published",
  startsAt: new Date("2026-12-18T15:00:00.000Z"),
  duration: 60,
  price: "2.50",
  online: true,
  meetingUrl: "https://meet.google.com/abc-defg-hij",
  course: { name: "Física 1" },
  tutor: person("Tito", "Tutor"),
  participants: [participant()],
  ...overrides,
});

const participant = (overrides: Record<string, unknown> = {}) => ({
  id: 70,
  studentRating: null,
  tutorRating: null,
  student: person("Ana", "Pérez"),
  reports: [],
  ...overrides,
});

const mockOpenRows = (...rows: ReturnType<typeof openRow>[]) => {
  vi.mocked(db.openSession.count).mockResolvedValue(rows.length);
  vi.mocked(db.openSession.findMany).mockResolvedValue(rows as any);
};

const signInAs = (id: string) => vi.mocked(auth).mockResolvedValue({ user: { id } } as any);

const queryArgs = () => vi.mocked(db.individualSession.findMany).mock.calls[0][0] as any;

describe("historial de tutorías", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    signInAs("ana");
    mockRows();
    mockOpenRows();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debería rechazar sin sesión activa", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    await expect(getSessionHistory(ALL)).rejects.toThrow("Unauthorized");
    expect(db.individualSession.count).not.toHaveBeenCalled();
    expect(db.individualSession.findMany).not.toHaveBeenCalled();
    expect(db.openSession.findMany).not.toHaveBeenCalled();
  });

  it("debería buscar solo las tutorías cerradas del usuario, de la más reciente a la más antigua", async () => {
    await getSessionHistory(ALL);

    const { where, orderBy, take } = queryArgs();
    expect(where).toEqual({
      AND: [
        { OR: [{ studentId: "ana" }, { tutorId: "ana" }] },
        {
          OR: [
            { status: "accepted", sessionDateTime: { lt: NOW } },
            { status: "canceled" },
            { status: "rejected" },
            {
              status: "requested",
              sessionDateTime: { lte: new Date("2026-12-20T16:00:00.000Z") },
            },
          ],
        },
      ],
    });
    expect(orderBy).toEqual([{ sessionDateTime: "desc" }, { id: "desc" }]);
    expect(take).toBe(HISTORY_PAGE_SIZE);
    expect(vi.mocked(db.individualSession.count).mock.calls[0][0]).toEqual({ where });
  });

  it("debería filtrar por papel y por resultado", async () => {
    await getSessionHistory({ role: "tutor", result: "canceled", page: 1 });

    expect(queryArgs().where).toEqual({ AND: [{ tutorId: "ana" }, { status: "canceled" }] });
  });

  it("debería llevar a la última página cuando se pide una que no existe", async () => {
    // Las páginas salen de la suma de las dos fuentes.
    vi.mocked(db.individualSession.count).mockResolvedValue(HISTORY_PAGE_SIZE + 1);
    vi.mocked(db.openSession.count).mockResolvedValue(HISTORY_PAGE_SIZE);

    const { page, totalPages } = await getSessionHistory({ ...ALL, page: 99 });

    expect([page, totalPages]).toEqual([3, 3]);
    expect(queryArgs().take).toBe(HISTORY_PAGE_SIZE * 3);
  });

  it("no debería pedir ni devolver el contacto, el enlace, los comentarios o la nota de la otra persona", async () => {
    mockRows(row({ studentRating: "4.5", tutorRating: "1.0" }));

    const { items } = await getSessionHistory(ALL);

    // Igualdad exacta: un campo nuevo en la respuesta tiene que pasar por aquí.
    expect(items).toEqual([
      {
        kind: "individual",
        sessionId: 1,
        role: "student",
        result: "completed",
        courseName: "Cálculo 1",
        withName: "Tito Tutor",
        sessionDateTime: new Date("2026-12-18T15:00:00.000Z"),
        duration: 90,
        price: 7.5,
        online: true,
        feedback: { ownRating: 4.5, reported: false, canRate: false, canReport: true },
      },
    ]);
    const { select } = queryArgs();
    for (const field of ["meetingUrl", "place", "studentComment", "tutorComment"]) {
      expect(select).not.toHaveProperty(field);
    }
    const names = { select: { firstname: true, lastname: true } };
    expect([select.student, select.tutor]).toEqual([names, names]);
  });

  it("debería mostrarle al tutor su nota y el nombre del estudiante", async () => {
    signInAs("tito");
    mockRows(row({ studentRating: "4.5", tutorRating: "3.0" }));

    const { items } = await getSessionHistory(ALL);

    expect(items[0]).toMatchObject({ role: "tutor", withName: "Ana Pérez" });
    expect(items[0]).toHaveProperty("feedback.ownRating", 3);
  });

  it.each([
    ["justo a los 30 días", DAYS_30_AGO, true],
    ["un milisegundo después de los 30 días", new Date(DAYS_30_AGO.getTime() - 1), false],
  ])("¿se puede calificar %s?", async (_caso, sessionDateTime, canRate) => {
    mockRows(row({ sessionDateTime }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      feedback: { canRate, canReport: canRate },
    });
  });

  it("debería dejar reportar, pero no calificar, mientras no termine", async () => {
    mockRows(row({ sessionDateTime: new Date(NOW.getTime() - 89 * 60_000) }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      feedback: { canRate: false, canReport: true },
    });
  });

  it("debería dejar calificar aunque la otra persona ya lo haya hecho", async () => {
    mockRows(row({ tutorRating: "5.0" }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      feedback: { canRate: true, ownRating: null },
    });
  });

  it("no debería mostrar un reporte propio como una nota de 0", async () => {
    mockRows(row({ studentRating: "0.0", reports: [{ id: 3 }] }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      feedback: { reported: true, ownRating: null, canRate: false, canReport: false },
    });
    // Solo se consultan los reportes del propio usuario.
    expect(queryArgs().select.reports.where).toEqual({ reporterId: "ana" });
  });

  it("debería conservar la nota de quien calificó y después reportó", async () => {
    mockRows(row({ studentRating: "4.5", reports: [{ id: 3 }] }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      feedback: { reported: true, ownRating: 4.5, canReport: false },
    });
  });

  it("no debería dejar calificar a quien reportó aunque su nota vuelva a estar vacía", async () => {
    // Así queda la fila cuando un admin declara infundado el reporte.
    mockRows(row({ studentRating: null, reports: [{ id: 3 }] }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({
      feedback: { reported: true, canRate: false },
    });
  });

  it.each([
    ["canceled", "canceled"],
    ["rejected", "rejected"],
    ["requested", "unanswered"],
  ])("una sesión %s debería salir como %s y sin calificar", async (status, result) => {
    mockRows(row({ status }));

    expect((await getSessionHistory(ALL)).items[0]).toMatchObject({ result, feedback: null });
  });

  describe("tutorías abiertas", () => {
    it("debería darle al inscrito el tutor y su opinión, sin contactos ni otros inscritos", async () => {
      mockOpenRows(openRow({ participants: [participant({ tutorRating: "1.0" })] }));

      expect((await getSessionHistory(ALL)).items).toEqual([
        {
          kind: "open",
          openSessionId: 7,
          role: "student",
          result: "completed",
          courseName: "Física 1",
          withName: "Tito Tutor",
          sessionDateTime: new Date("2026-12-18T15:00:00.000Z"),
          duration: 60,
          price: 2.5,
          online: true,
          participantId: 70,
          feedback: { ownRating: null, reported: false, canRate: true, canReport: true },
        },
      ]);
      const { select } = vi.mocked(db.openSession.findMany).mock.calls[0][0] as any;
      for (const field of ["meetingUrl", "place", "cancelReason"]) {
        expect(select).not.toHaveProperty(field);
      }
      const names = { select: { firstname: true, lastname: true } };
      expect([select.tutor, select.participants.select.student]).toEqual([names, names]);
      expect(select.participants.where).toEqual({
        status: "joined",
        OR: [{ studentId: "ana" }, { openSession: { tutorId: "ana" } }],
      });
    });

    it.each([
      ["published", [participant()], "completed"],
      ["published", [], "empty"],
      ["canceled", [], "canceled"],
    ])("una %s con %j debería salirle al tutor como %s", async (status, participants, result) => {
      signInAs("tito");
      mockOpenRows(openRow({ status, participants }));

      const [item] = (await getSessionHistory(ALL)).items;
      expect(item).toMatchObject({ role: "tutor", result });
      expect(item).toHaveProperty("attendees.length", participants.length);
    });

    it.each(["rejected", "unanswered"] as const)(
      "no debería buscarlas entre las que tienen resultado %s",
      async (result) => {
        await getSessionHistory({ ...ALL, result });
        expect(db.openSession.count).not.toHaveBeenCalled();
        expect(db.openSession.findMany).not.toHaveBeenCalled();
      }
    );
  });
});

describe("filtros del historial en la URL", () => {
  it("debería leer los filtros válidos", () => {
    expect(parseHistoryFilters({ role: "tutor", result: "unanswered", page: "3" })).toEqual({
      role: "tutor",
      result: "unanswered",
      page: 3,
    });
  });

  it.each([
    [{}],
    [{ role: "admin", result: "requested", page: "0" }],
    [{ role: ["tutor", "student"], result: "", page: "1.5" }],
    [{ page: "-2" }],
    [{ page: "1e99" }],
  ])("debería ignorar los valores que no conoce: %j", (params) => {
    expect(parseHistoryFilters(params)).toEqual(ALL);
  });

  it("debería escribir en la URL solo lo que no es por defecto", () => {
    expect(historyHref(ALL)).toBe("/home/history");
    expect(historyHref({ role: "student", result: "completed", page: 2 })).toBe(
      "/home/history?role=student&result=completed&page=2"
    );
  });
});
