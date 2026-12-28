import * as z from "zod";

export const CloseReportSchema = z.object({
  reportId: z.number().int().positive(),
  status: z.enum(["resolved", "dismissed"], {
    required_error: "Elige un resultado",
    invalid_type_error: "Elige un resultado",
  }),
  // Interna: solo la ven los admins.
  notes: z.string().trim().max(1000, "La nota no debe contener más de 1000 caracteres"),
});
