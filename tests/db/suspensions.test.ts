import { beforeEach, describe, expect, it } from "vitest";
import { getCourseSlots, requestIndividualSession } from "@/actions/session-request";
import { liftSuspension, suspendAccount } from "@/actions/suspensions";
import { getSuspendedAccounts, searchAccounts } from "@/data/admin-users";
import { db } from "@/lib/db";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, holdTutorLock, resetDatabase, signInAs, waitForWaiters } from "./helpers";

const { admin, tutor, mentor, student, otherStudent } = FICTIONAL_USERS;
const courseId = FICTIONAL_COURSES.regular.id;

const suspend = (userId = tutor.id) => {
  signInAs(admin);
  return suspendAccount({ userId, reason: "Motivo de prueba", until: "" });
};

const request = () => {
  signInAs(student);
  return requestIndividualSession({
    studentId: student.id,
    tutorId: tutor.id,
    courseId,
    sessionDateTime: bookableStart().toISOString(),
    duration: 60,
    price: 5,
    place: "Biblioteca",
    online: false,
    topic: "Tema de prueba",
  });
};

const NOT_OFFERED = { error_message: "Este tutor no ofrece tutorías para el curso elegido" };

/** Pone a `first` y luego a `second` en la fila del candado del tutor, y los suelta. */
async function inOrder<A, B>(first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
  const lock = await holdTutorLock(tutor.id);
  const pending: Promise<unknown>[] = [lock.done];
  try {
    const a = first();
    pending.push(a);
    await waitForWaiters(1);
    const b = second();
    pending.push(b);
    await waitForWaiters(2);
    lock.release();
    return await Promise.all([a, b]);
  } finally {
    lock.release();
    await Promise.allSettled(pending);
  }
}

beforeEach(async () => {
  await resetDatabase();
});

describe("una solicitud mientras se suspende al tutor", () => {
  it("debería rechazarla, sin revelar por qué, si la suspensión va primero", async () => {
    const [suspended, requested] = await inOrder(suspend, request);

    expect(suspended).toHaveProperty("success");
    expect(requested).toEqual(NOT_OFFERED);
    expect(await db.individualSession.count()).toBe(0);
  });

  it("debería conservarla si la solicitud va primero", async () => {
    const [requested, suspended] = await inOrder(request, suspend);

    expect(requested).toBeUndefined();
    expect(suspended).toHaveProperty("success");
    expect(await db.individualSession.findMany({ select: { status: true } })).toEqual([
      { status: "requested" },
    ]);
  });
});

describe("suspender y levantar", () => {
  const offeredTutors = async () => {
    signInAs(student);
    return (await getCourseSlots(courseId)).tutors.map(({ id }) => id).sort();
  };

  it("debería ocultar al tutor de los horarios, conservar sus aceptadas y devolverlo al levantarla", async () => {
    await db.individualSession.create({
      data: {
        studentId: student.id,
        tutorId: tutor.id,
        courseId,
        sessionDateTime: bookableStart(),
        duration: 60,
        price: 5,
        online: false,
        topic: "Tema de prueba",
        status: "accepted",
      },
    });

    expect(await suspend()).toHaveProperty("success");
    expect(await offeredTutors()).toEqual([mentor.id]);
    expect(await db.individualSession.findFirst({ select: { status: true } })).toEqual({
      status: "accepted",
    });

    signInAs(admin);
    expect(await liftSuspension({ userId: tutor.id })).toHaveProperty("success");
    expect(await liftSuspension({ userId: tutor.id })).toHaveProperty("error");
    expect(await offeredTutors()).toEqual([mentor.id, tutor.id].sort());
  });

  it("debería volver a ofrecer al tutor cuando vence, sin que nadie la levante", async () => {
    await suspend();
    await db.user.update({
      where: { id: tutor.id },
      data: { suspendedUntil: new Date(Date.now() - 1_000) },
    });

    expect(await offeredTutors()).toContain(tutor.id);
    signInAs(admin);
    expect(await getSuspendedAccounts()).toEqual([]);
  });

  it("debería aceptar solo una de dos suspensiones simultáneas", async () => {
    const results = await inOrder(suspend, suspend);

    expect(results.filter((result) => "success" in result)).toHaveLength(1);
  });
});

describe("búsqueda de cuentas", () => {
  const search = async (query: string) => (await searchAccounts(query)).accounts.map(({ id }) => id);

  beforeEach(async () => {
    signInAs(admin);
    await db.user.update({
      where: { id: student.id },
      data: { firstname: "José", lastname: "Muñoz", email: "jose.munoz@yachaytech.edu.ec" },
    });
  });

  it.each([
    ["el correo", "JOSE.MUNOZ@yachaytech.edu.ec"],
    ["el nombre con tildes", "josé muñoz"],
    ["el nombre sin tildes", "munoz  jose"],
    ["una parte", "muñ"],
  ])("debería encontrar por %s", async (_caso, query) => {
    expect(await search(query)).toEqual([student.id]);
  });

  it("debería exigir todas las palabras y omitir cuentas eliminadas", async () => {
    expect(await search("jose dos")).toEqual([]);
    expect(await search("ficticio dos")).toEqual([otherStudent.id]);

    await db.user.update({ where: { id: otherStudent.id }, data: { deletedAt: new Date() } });
    expect(await search("ficticio dos")).toEqual([]);
  });

  it("debería listar las suspendidas con su motivo", async () => {
    await suspend(otherStudent.id);

    expect(await getSuspendedAccounts()).toMatchObject([
      { id: otherStudent.id, suspension: { reason: "Motivo de prueba", until: null } },
    ]);
  });
});
