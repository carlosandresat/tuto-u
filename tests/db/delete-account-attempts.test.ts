import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "@/actions/account";
import { db } from "@/lib/db";
import {
  LOGIN_BLOCKED_MESSAGE,
  LOGIN_LIMITS,
  clearLoginAttempts,
  reserveLoginAttempt,
} from "@/lib/login-throttle";
import { FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";

const IP = "203.0.113.7";
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-real-ip": IP })),
}));

const { student } = FICTIONAL_USERS;
const PASSWORD = "clave-de-prueba";
const WRONG = "La contraseña no es correcta.";
const { max } = LOGIN_LIMITS.pair;

const isDeleted = async () =>
  (await db.user.findUniqueOrThrow({ where: { id: student.id } })).deletedAt !== null;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", "secreto-de-prueba");
  await resetDatabase();
  await db.user.update({
    where: { id: student.id },
    data: { password: await bcrypt.hash(PASSWORD, 4) },
  });
  signInAs(student);
});

describe("límite de intentos al eliminar la cuenta", () => {
  it("debería bloquear los intentos simultáneos que pasan del límite, y luego la contraseña correcta", async () => {
    const results = await Promise.all(
      Array.from({ length: max + 5 }, () => deleteAccount({ password: "incorrecta" }))
    );
    expect(results.filter((r) => r?.error === WRONG)).toHaveLength(max);
    expect(results.filter((r) => r?.error === LOGIN_BLOCKED_MESSAGE)).toHaveLength(5);

    expect(await deleteAccount({ password: PASSWORD })).toEqual({ error: LOGIN_BLOCKED_MESSAGE });
    expect(await isDeleted()).toBe(false);
  });

  it("NO debería impedir el inicio de sesión, y restablecer la contraseña quita el bloqueo", async () => {
    for (let i = 0; i <= max; i++) await deleteAccount({ password: "incorrecta" });
    expect(await reserveLoginAttempt("form", student.email, IP)).toBe(true);

    await clearLoginAttempts(student.email, IP);
    expect(await deleteAccount({ password: "incorrecta" })).toEqual({ error: WRONG });
  });

  it("debería eliminar la cuenta con la contraseña correcta tras algunos fallos", async () => {
    for (let i = 0; i < max - 1; i++) await deleteAccount({ password: "incorrecta" });
    expect(await isDeleted()).toBe(false);

    // La sesión simulada no trae signOut: aquí importa lo que quedó en la base.
    await deleteAccount({ password: PASSWORD }).catch(() => {});
    expect(await isDeleted()).toBe(true);
  });
});
