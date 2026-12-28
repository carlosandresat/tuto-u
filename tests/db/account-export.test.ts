import { beforeEach, describe, expect, it } from "vitest";
import { getAccountExport } from "@/data/account-export";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, resetDatabase, signInAs } from "./helpers";

const { tutor, student, otherStudent, admin } = FICTIONAL_USERS;
const ENLACE = "https://meet.example/abierta";
const HOUR = 60 * 60 * 1000;

const createOpenSession = (overrides = {}) =>
  db.openSession.create({
    data: {
      tutorId: tutor.id,
      courseId: FICTIONAL_COURSES.regular.id,
      startsAt: new Date(Date.now() - 24 * HOUR),
      duration: 60,
      price: 2.5,
      capacity: 5,
      topic: "Tema de prueba",
      online: true,
      meetingUrl: ENLACE,
      ...overrides,
    },
  });

const join = (openSessionId: number, studentId: string, overrides = {}) =>
  db.openSessionParticipant.create({ data: { openSessionId, studentId, ...overrides } });

const exportAs = async (user: { id: string }) => {
  signInAs(user);
  const data = await getAccountExport();
  return { data, json: JSON.stringify(data) };
};

beforeEach(async () => {
  await resetDatabase();
  for (const { id } of [tutor, student, otherStudent]) {
    await db.user.update({ where: { id }, data: { whatsapp: `whatsapp-${id}` } });
  }
});

describe("descargar los datos de tutorías abiertas", () => {
  /** Una tutoría pasada con dos inscritos: cada parte opinó de la otra. */
  const pastSession = async () => {
    const { id } = await createOpenSession();
    const participant = await join(id, student.id, {
      studentRating: 4,
      studentComment: "COMENTARIO-ESTUDIANTE",
      tutorRating: 3,
      tutorComment: "COMENTARIO-TUTOR",
    });
    await join(id, otherStudent.id, { status: "left", leftAt: new Date() });
    return { id, participantId: participant.id };
  };

  it("debería dar al tutor los nombres de sus inscritos y lo que él opinó, nada más", async () => {
    const { id } = await pastSession();

    const { data, json } = await exportAs(tutor);

    expect(data.tutoriasAbiertasQuePublicaste).toEqual([
      expect.objectContaining({
        id,
        precioPorPersona: 2.5,
        cupo: 5,
        enlace: ENLACE,
        inscritos: [
          {
            nombre: "Estudiante Uno Ficticio",
            inscripcion: "inscrito",
            tuCalificacion: 3,
            tuComentario: "COMENTARIO-TUTOR",
          },
          {
            nombre: "Estudiante Dos Ficticio",
            inscripcion: "salió",
            tuCalificacion: null,
            tuComentario: null,
          },
        ],
      }),
    ]);
    expect(json).not.toContain("COMENTARIO-ESTUDIANTE");
    expect(json).not.toContain(student.email);
    expect(json).not.toContain(`whatsapp-${student.id}`);
  });

  it("debería dar al estudiante solo el nombre del tutor y lo que él opinó", async () => {
    await pastSession();

    const { data, json } = await exportAs(student);

    expect(data.tutoriasAbiertasALasQueTeUniste).toEqual([
      expect.objectContaining({
        tutor: "Tutor Ficticio",
        inscripcion: "inscrito",
        enlace: ENLACE,
        tuCalificacion: 4,
        tuComentario: "COMENTARIO-ESTUDIANTE",
      }),
    ]);
    expect(json).not.toContain("COMENTARIO-TUTOR");
    expect(json).not.toContain("Estudiante Dos");
    expect(json).not.toContain(tutor.email);
    expect(json).not.toContain(`whatsapp-${tutor.id}`);
  });

  it("debería ocultar el enlace y el motivo a quien salió, y solo el enlace si se canceló", async () => {
    const canceled = await createOpenSession({
      startsAt: bookableStart(),
      status: "canceled",
      cancelReason: "MOTIVO",
    });
    await join(canceled.id, student.id);
    await join(canceled.id, otherStudent.id, { status: "left", leftAt: new Date() });

    const joined = await exportAs(student);
    expect(joined.data.tutoriasAbiertasALasQueTeUniste[0]).toMatchObject({
      motivoDeCancelacion: "MOTIVO",
      enlace: null,
    });
    const left = await exportAs(otherStudent);
    expect(left.json).not.toContain("MOTIVO");
    expect(left.json).not.toContain(ENLACE);
    const own = await exportAs(tutor);
    expect(own.data.tutoriasAbiertasQuePublicaste[0].motivoDeCancelacion).toBe("MOTIVO");
  });

  it("debería incluir las que ocultó", async () => {
    const { id } = await createOpenSession();
    await db.openSessionDismissal.create({ data: { userId: student.id, openSessionId: id } });

    const { data } = await exportAs(student);
    expect(data.tutoriasAbiertasQueOcultaste).toEqual([
      expect.objectContaining({ id, curso: FICTIONAL_COURSES.regular.name }),
    ]);
  });

  it("debería listar los reportes propios sin el resultado ni la nota, y no delatar los ajenos", async () => {
    const { id, participantId } = await pastSession();
    const resolvedAt = new Date();
    await db.sessionReport.create({
      data: {
        openParticipantId: participantId,
        reporterId: tutor.id,
        description: "REPORTE-TUTOR",
        status: "dismissed",
        adminNotes: "NOTA-INTERNA",
        resolvedById: admin.id,
        resolvedAt,
      },
    });

    const own = await exportAs(tutor);
    expect(own.data.reportesQueHiciste).toEqual([
      {
        tipo: "tutoría abierta",
        tutoria: id,
        inscrito: "Estudiante Uno Ficticio",
        descripcion: "REPORTE-TUTOR",
        fecha: expect.any(Date),
        estado: "revisado",
        revisado: resolvedAt,
      },
    ]);
    expect(own.json).not.toContain("NOTA-INTERNA");
    expect(own.json).not.toContain("dismissed");

    const reported = await exportAs(student);
    expect(reported.json).not.toContain("REPORTE-TUTOR");
    expect(reported.data.reportesQueHiciste).toEqual([]);
  });
});

describe("descargar otros datos nuevos", () => {
  it("debería incluir el motivo de cancelación de una individual y la suspensión", async () => {
    await db.individualSession.create({
      data: {
        studentId: student.id,
        tutorId: tutor.id,
        courseId: FICTIONAL_COURSES.regular.id,
        sessionDateTime: bookableStart(),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "canceled",
        cancelReason: "MOTIVO",
      },
    });
    const suspension = {
      suspendedAt: new Date("2026-01-01T00:00:00Z"),
      suspendedUntil: new Date("2026-01-08T00:00:00Z"),
      suspensionReason: "Motivo de prueba",
    };
    await db.user.update({ where: { id: student.id }, data: suspension });

    const { data } = await exportAs(student);

    expect(data.tutorias[0].motivoDeCancelacion).toBe("MOTIVO");
    expect(data.cuenta.suspension).toEqual({
      desde: suspension.suspendedAt,
      hasta: suspension.suspendedUntil,
      motivo: suspension.suspensionReason,
    });
    expect((await exportAs(tutor)).data.cuenta.suspension).toBeNull();
  });
});
