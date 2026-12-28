import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/auth";
import { getUserNameByUsername, getUserProfile } from "@/data/profile";
import { FICTIONAL_USERS } from "./fictional-users";
import { resetDatabase, signInAs } from "./helpers";

const { tutor, student, otherStudent } = FICTIONAL_USERS;

const view = async (username: string) => ({
  profile: await getUserProfile(username),
  name: await getUserNameByUsername(username),
});

beforeEach(async () => {
  await resetDatabase();
});

describe("perfil sin iniciar sesión", () => {
  beforeEach(() => {
    vi.mocked(auth).mockResolvedValue(null as never);
  });

  it("debería mostrar el de un tutor", async () => {
    const { profile, name } = await view(tutor.username);

    expect(profile.error).toBeUndefined();
    expect(name).toBe(`${tutor.firstname} ${tutor.lastname}`);
  });

  it("debería responder igual si no da tutorías que si no existe", async () => {
    const hidden = await view(student.username);

    expect(hidden.profile).toEqual({
      error: "Inicia sesión para ver este perfil",
      requiresSession: true,
    });
    expect(hidden).toEqual(await view("no.existe"));
  });
});

describe("perfil con sesión", () => {
  it("debería mostrar el de quien no da tutorías", async () => {
    signInAs(otherStudent);
    const { profile, name } = await view(student.username);

    expect(profile.error).toBeUndefined();
    expect(name).toBe(`${student.firstname} ${student.lastname}`);
  });

  it("debería decir que no se encontró a quien no existe", async () => {
    signInAs(otherStudent);

    expect((await view("no.existe")).profile).toMatchObject({ requiresSession: false });
  });
});
