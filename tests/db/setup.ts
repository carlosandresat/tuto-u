import { vi } from "vitest";
import { assertLocalDatabase } from "./guard.mjs";
import { FICTIONAL_USERS } from "./fictional-users";

assertLocalDatabase(process.env);
process.env.ADMIN_EMAILS = FICTIONAL_USERS.admin.email;

// Lo único simulado: la sesión, el envío de correos y las funciones de Next que
// necesitan una petición. La base y el resto del código son los reales.
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async () => ({ data: { id: "correo-simulado" }, error: null }) };
    batch = { send: async () => ({ data: { data: [] }, error: null }) };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// La real lanza una excepción; aquí la acción termina y devuelve undefined.
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
