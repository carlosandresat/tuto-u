import { vi, describe, it, expect, beforeEach } from "vitest";

// proxy.ts envuelve su función con auth(): con esta identidad se la puede
// llamar directamente con un req falso.
vi.mock("next-auth", () => ({ default: vi.fn(() => ({ auth: (handler: any) => handler })) }));
vi.mock("next-auth/providers/credentials", () => ({ default: vi.fn((c: any) => c) }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { user: { updateMany: vi.fn(), findUnique: vi.fn() } } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { proxy } from "@/proxy";
import { acceptTerms } from "@/actions/terms";
import { getTermsStatus } from "@/data/terms";
import { TERMS_VERSION } from "@/lib/legal";

const visit = (path: string, session: object | null, method = "GET"): string | null => {
  const response = (proxy as any)({
    nextUrl: new URL(path, "https://tutou.app"),
    method,
    auth: session,
  }) as Response | undefined;
  const location = response?.headers.get("location");
  if (!location) return null;
  const url = new URL(location);
  return `${url.pathname}${url.search}`;
};

describe("proxy - aceptación de los términos", () => {
  const pending = { user: {}, termsAccepted: false };

  it("debería mandar a aceptar los términos y recordar la página pedida", () => {
    expect(visit("/home/history?tab=1", pending)).toBe(
      "/accept-terms?callbackUrl=%2Fhome%2Fhistory%3Ftab%3D1"
    );
  });

  it.each([["/accept-terms"], ["/account"], ["/account/export"], ["/terms"], ["/privacy"], ["/"], ["/ana/profile"], ["/api/auth/signout"]])(
    "NO debería redirigir desde %s",
    (path) => {
      expect(visit(path, pending)).toBeNull();
    }
  );

  it("NO debería redirigir una server action: el botón de aceptar hace POST a la página pedida", () => {
    expect(visit("/home/history", pending, "POST")).toBeNull();
  });

  it("debería dejar pasar a quien ya aceptó", () => {
    expect(visit("/home", { user: {}, termsAccepted: true })).toBeNull();
  });

  it("debería dejar pasar cuando no se sabe si aceptó (falla de la base)", () => {
    expect(visit("/home", { user: {} })).toBeNull();
  });

  it("debería pedir login, no los términos, a quien no tiene sesión", () => {
    expect(visit("/accept-terms", null)).toBe("/auth/login?callbackUrl=%2Faccept-terms");
  });
});

describe("data/terms - getTermsStatus", () => {
  it.each([
    [null, "pending"],
    ["2020-01-01", "outdated"],
    [TERMS_VERSION, "accepted"],
  ])("debería distinguir la versión aceptada (%s -> %s)", async (termsVersion, expected) => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
    vi.mocked(db.user.findUnique).mockResolvedValue({ termsVersion } as any);

    expect(await getTermsStatus()).toBe(expected);
  });
});

describe("actions/terms - acceptTerms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
    vi.mocked(db.user.updateMany).mockResolvedValue({ count: 1 });
  });

  it("debería guardar la fecha y la versión vigente, y volver a la página pedida", async () => {
    await expect(acceptTerms({ acceptTerms: true }, "/home/history")).rejects.toThrow(
      "REDIRECT /home/history"
    );
    expect(db.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: "user123",
        OR: [{ termsVersion: null }, { termsVersion: { not: TERMS_VERSION } }],
      },
      data: { termsAcceptedAt: expect.any(Date), termsVersion: TERMS_VERSION },
    });
  });

  it("NO debería redirigir fuera del sitio", async () => {
    await expect(acceptTerms({ acceptTerms: true }, "https://evil.com")).rejects.toThrow(
      /^REDIRECT \/home$/
    );
  });

  it("debería rechazar si no se marcó la casilla", async () => {
    expect(await acceptTerms({ acceptTerms: false })).toHaveProperty("error");
    expect(db.user.updateMany).not.toHaveBeenCalled();
  });

  it("debería rechazar sin sesión", async () => {
    vi.mocked(auth).mockResolvedValue(null as any);

    expect(await acceptTerms({ acceptTerms: true })).toHaveProperty("error");
    expect(db.user.updateMany).not.toHaveBeenCalled();
  });

  it("debería devolver un error, sin lanzar, cuando falla la base de datos", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(db.user.updateMany).mockRejectedValue(new Error("db caída"));

    expect(await acceptTerms({ acceptTerms: true })).toEqual({
      error: "No se pudo guardar tu aceptación. Inténtalo de nuevo.",
    });
  });
});
