import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { batchMock } = vi.hoisted(() => ({ batchMock: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    batch = { send: batchMock };
  },
}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));

import { notifyAdminsOfNewReport } from "@/lib/report-mail";

describe("notifyAdminsOfNewReport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    batchMock.mockResolvedValue({ data: { data: [] }, error: null });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("debería escribir a cada admin con un enlace al panel", async () => {
    vi.stubEnv("ADMIN_EMAILS", "Uno@yachaytech.edu.ec, dos@yachaytech.edu.ec");

    expect(await notifyAdminsOfNewReport()).toEqual({ ok: true });

    const emails = batchMock.mock.calls[0][0];
    expect(emails.map(({ to }: { to: string }) => to)).toEqual([
      "uno@yachaytech.edu.ec",
      "dos@yachaytech.edu.ec",
    ]);
    expect(renderToStaticMarkup(emails[0].react)).toContain("https://tutou.app/admin/reports");
  });

  it("no debería enviar nada si no hay admins configurados", async () => {
    vi.stubEnv("ADMIN_EMAILS", "");

    expect(await notifyAdminsOfNewReport()).toEqual({ ok: true });
    expect(batchMock).not.toHaveBeenCalled();
  });
});
