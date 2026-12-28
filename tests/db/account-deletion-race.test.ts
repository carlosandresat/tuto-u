import { beforeEach, describe, expect, it } from "vitest";
import { requestIndividualSession } from "@/actions/session-request";
import { db } from "@/lib/db";
import { eraseAccount } from "@/lib/account-deletion";
import { FICTIONAL_COURSES, FICTIONAL_USERS } from "./fictional-users";
import { bookableStart, holdTutorLock, resetDatabase, signInAs, waitForWaiters } from "./helpers";

const { tutor, student } = FICTIONAL_USERS;

const request = () =>
  requestIndividualSession({
    studentId: student.id,
    tutorId: tutor.id,
    courseId: FICTIONAL_COURSES.regular.id,
    sessionDateTime: bookableStart().toISOString(),
    duration: 60,
    price: 5,
    place: "Biblioteca",
    online: false,
    topic: "Tema de prueba",
  });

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
  signInAs(student);
});

describe("una solicitud mientras el tutor elimina su cuenta", () => {
  it("debería rechazarla si la cuenta se elimina primero", async () => {
    const [, result] = await inOrder(() => eraseAccount(tutor.id), request);

    expect(result).toEqual({
      error_message: "Este tutor no ofrece tutorías para el curso elegido",
    });
    expect(await db.individualSession.count()).toBe(0);
  });

  it("debería cancelarla y avisar si la solicitud entra primero", async () => {
    const [, erased] = await inOrder(request, () => eraseAccount(tutor.id));

    expect(erased?.canceledSessions).toHaveLength(1);
    expect(erased?.canceledSessions[0].recipientEmail).toBe(student.email);
    expect(await db.individualSession.findMany({ select: { status: true } })).toEqual([
      { status: "canceled" },
    ]);
  });
});
