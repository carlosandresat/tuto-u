import { describe, it, expect, vi } from "vitest";

// Regla del proyecto: toda prueba mockea @/auth y @/lib/db.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));

import { normalizeEmail } from "@/lib/email";
import { normalizeEmail as normalizeEmailFromMentors } from "@/lib/mentors";

describe("lib/email - normalizeEmail", () => {
  it("debería quitar espacios y pasar a minúsculas", () => {
    expect(normalizeEmail("  Ana.Lopez@YachayTech.edu.ec\n")).toBe(
      "ana.lopez@yachaytech.edu.ec"
    );
  });

  it("debería dejar igual un correo ya normalizado", () => {
    expect(normalizeEmail("ana.lopez@yachaytech.edu.ec")).toBe("ana.lopez@yachaytech.edu.ec");
  });

  it("debería seguir disponible desde lib/mentors", () => {
    expect(normalizeEmailFromMentors).toBe(normalizeEmail);
  });
});
