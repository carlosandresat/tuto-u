import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/open-session-mail", () => ({
  sendOpenSessionJoinedEmail: vi.fn(),
  sendOpenSessionCanceledEmails: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn(),
    openSession: { findUnique: vi.fn() },
    openSessionParticipant: { updateMany: vi.fn() },
    openSessionDismissal: { createMany: vi.fn() },
    // Las usa isActiveMentor.
    academicPeriod: { findFirst: vi.fn() },
  },
}));

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  cancelOpenSession,
  dismissOpenSession,
  joinOpenSession,
  leaveOpenSession,
  publishOpenSession,
  type OpenSessionActionResult,
} from "@/actions/open-sessions";
import { db } from "@/lib/db";
import { listPublishableStarts } from "@/lib/open-session-rules";

const publish = () =>
  publishOpenSession({
    courseId: 1,
    startsAt: listPublishableStarts()[5].toISOString(),
    duration: 60,
    price: 2,
    capacity: 5,
    topic: "Repaso del parcial",
    online: false,
    place: "Biblioteca",
  });

const byId = { cancelOpenSession, dismissOpenSession, joinOpenSession, leaveOpenSession };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(auth).mockResolvedValue({ user: { id: "ana" } } as any);
});

const nothingTouched = () => {
  expect(db.$transaction).not.toHaveBeenCalled();
  expect(db.openSession.findUnique).not.toHaveBeenCalled();
  expect(db.openSessionParticipant.updateMany).not.toHaveBeenCalled();
  expect(db.openSessionDismissal.createMany).not.toHaveBeenCalled();
};

describe("acciones de las tutorías abiertas", () => {
  it.each(
    Object.entries({ publishOpenSession: publish, ...byId } as Record<
      string,
      (id: number) => Promise<OpenSessionActionResult>
    >)
  )("%s debería rechazar sin sesión", async (_name, run) => {
    vi.mocked(auth).mockResolvedValue(null as any);
    expect(await run(1)).toEqual({ error: "Debes iniciar sesión para realizar esta acción." });
    nothingTouched();
  });

  it.each(Object.entries(byId))("%s debería rechazar un id inválido", async (_name, action) => {
    for (const id of [0, -1, 1.5, "1", undefined, { gt: 0 }]) {
      expect(await action(id as any)).toHaveProperty("error");
    }
    nothingTouched();
  });

  it("publicar debería validar otra vez en el servidor", async () => {
    expect(await publishOpenSession({ price: 2 } as any)).toHaveProperty("error");
    nothingTouched();
  });

  it("debería devolver un error, sin lanzar, si falla la base", async () => {
    vi.mocked(db.$transaction).mockRejectedValue(new Error("db caída"));
    vi.mocked(db.openSession.findUnique).mockResolvedValue({ tutorId: "otro" } as any);
    vi.mocked(db.openSessionParticipant.updateMany).mockRejectedValue(new Error("db caída"));
    vi.mocked(db.openSessionDismissal.createMany).mockRejectedValue(new Error("db caída"));

    expect(await publish()).toHaveProperty("error");
    for (const action of Object.values(byId)) {
      expect(await action(1)).toHaveProperty("error");
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("salir debería cambiar solo la inscripción de la sesión, antes del inicio", async () => {
    vi.mocked(db.openSessionParticipant.updateMany).mockResolvedValue({ count: 1 });
    expect(await leaveOpenSession(3)).toHaveProperty("success");
    expect(vi.mocked(db.openSessionParticipant.updateMany).mock.calls[0][0].where).toEqual({
      openSessionId: 3,
      studentId: "ana",
      status: "joined",
      openSession: { status: "published", startsAt: { gt: expect.any(Date) } },
    });
  });
});
