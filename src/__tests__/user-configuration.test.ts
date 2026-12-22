import { vi, describe, it, expect, beforeEach } from "vitest";
import {
  updateUserPricing,
  updateUserCourses,
  updateUserAvailability,
  updateUserDescription,
  updateUserModality,
} from "@/actions/user-configuration";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import {
  availabilityToFormValues,
  formValuesToAvailability,
} from "@/components/profile-availability-form";
import { AVAILABILITY_HOURS } from "@/lib/booking-rules";

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn(),
    userPricingConfiguration: { deleteMany: vi.fn(), createMany: vi.fn() },
    tutorCourse: { deleteMany: vi.fn(), createMany: vi.fn() },
    tutorAvailability: { deleteMany: vi.fn(), createMany: vi.fn() },
    user: { update: vi.fn() },
  },
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const sinSesion = () => vi.mocked(auth).mockResolvedValue(null as any);

describe("Server Actions - user-configuration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
    vi.mocked(db.$transaction).mockResolvedValue([] as any);
    // Cada operación devuelve una marca para comprobar el orden en la transacción.
    vi.mocked(db.userPricingConfiguration.deleteMany).mockReturnValue("borrar" as any);
    vi.mocked(db.userPricingConfiguration.createMany).mockReturnValue("crear" as any);
    vi.mocked(db.tutorCourse.deleteMany).mockReturnValue("borrar" as any);
    vi.mocked(db.tutorCourse.createMany).mockReturnValue("crear" as any);
    vi.mocked(db.tutorAvailability.deleteMany).mockReturnValue("borrar" as any);
    vi.mocked(db.tutorAvailability.createMany).mockReturnValue("crear" as any);
  });

  describe("updateUserPricing", () => {
    it("debería rechazar sin sesión y no tocar la base", async () => {
      sinSesion();
      const result = await updateUserPricing({ durations: ["1h"] });
      expect(result).toEqual({ error: "Usuario NO AUTORIZADO" });
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería guardar los precios en una sola transacción y devolver success", async () => {
      const result = await updateUserPricing({
        durations: ["0.5h", "1h", "3h"],
        priceHalfHour: 2.5,
        priceThreeHours: 10,
      });

      expect(result).toEqual({ success: "Precios actualizados" });
      expect(db.userPricingConfiguration.deleteMany).toHaveBeenCalledWith({
        where: { userId: "user123" },
      });
      expect(db.userPricingConfiguration.createMany).toHaveBeenCalledWith({
        data: [
          { userId: "user123", duration: 30, price: 2.5 },
          { userId: "user123", duration: 60, price: 0 },
          { userId: "user123", duration: 180, price: 10 },
        ],
      });
      expect(db.$transaction).toHaveBeenCalledWith(["borrar", "crear"]);
      expect(revalidatePath).toHaveBeenCalledWith("/home/myprofile");
    });

    it("debería rechazar una duración desconocida", async () => {
      const result = await updateUserPricing({ durations: ["4h"] });
      expect(result).toEqual({ error: "Campos inválidos" });
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería rechazar precios negativos", async () => {
      const result = await updateUserPricing({ durations: ["1h"], priceOneHour: -5 });
      expect(result).toHaveProperty("error");
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería devolver error si la transacción falla", async () => {
      vi.mocked(db.$transaction).mockRejectedValue(new Error("db caída"));
      const result = await updateUserPricing({ durations: ["1h"] });
      expect(result).toEqual({ error: "No se pudieron guardar los precios" });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("updateUserCourses", () => {
    it("debería rechazar sin sesión", async () => {
      sinSesion();
      const result = await updateUserCourses({ courses: [1] });
      expect(result).toEqual({ error: "Usuario NO AUTORIZADO" });
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería guardar las asignaturas sin repetidos en una transacción", async () => {
      const result = await updateUserCourses({ courses: [3, 5, 3] });

      expect(result).toEqual({ success: "Asignaturas actualizadas" });
      expect(db.tutorCourse.deleteMany).toHaveBeenCalledWith({
        where: { tutorId: "user123" },
      });
      expect(db.tutorCourse.createMany).toHaveBeenCalledWith({
        data: [
          { tutorId: "user123", courseId: 3 },
          { tutorId: "user123", courseId: 5 },
        ],
      });
      expect(db.$transaction).toHaveBeenCalledWith(["borrar", "crear"]);
      expect(revalidatePath).toHaveBeenCalledWith("/home/myprofile");
    });

    it("debería rechazar ids de asignatura no válidos", async () => {
      const result = await updateUserCourses({ courses: [0] });
      expect(result).toEqual({ error: "Campos inválidos" });
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería devolver error si la transacción falla", async () => {
      vi.mocked(db.$transaction).mockRejectedValue(new Error("FK"));
      const result = await updateUserCourses({ courses: [999] });
      expect(result).toEqual({ error: "No se pudieron guardar las asignaturas" });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("updateUserAvailability", () => {
    it("debería rechazar sin sesión", async () => {
      sinSesion();
      const result = await updateUserAvailability([{ dayOfWeek: 1, timeSlot: 13 }]);
      expect(result).toEqual({ error: "Usuario NO AUTORIZADO" });
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería guardar el horario en una transacción y devolver success", async () => {
      const result = await updateUserAvailability([
        { dayOfWeek: 1, timeSlot: 13 },
        { dayOfWeek: 2, timeSlot: 3 },
      ]);

      expect(result).toEqual({ success: "Horario actualizado" });
      expect(db.tutorAvailability.createMany).toHaveBeenCalledWith({
        data: [
          { tutorId: "user123", dayOfWeek: 1, timeSlot: 13 },
          { tutorId: "user123", dayOfWeek: 2, timeSlot: 3 },
        ],
      });
      expect(db.$transaction).toHaveBeenCalledWith(["borrar", "crear"]);
      expect(revalidatePath).toHaveBeenCalledWith("/home/myprofile");
    });

    it("debería aceptar un horario vacío para borrar toda la disponibilidad", async () => {
      const result = await updateUserAvailability([]);
      expect(result).toEqual({ success: "Horario actualizado" });
      expect(db.tutorAvailability.createMany).toHaveBeenCalledWith({ data: [] });
    });

    it.each([
      ["un día fuera de rango", [{ dayOfWeek: 7, timeSlot: 13 }]],
      ["una hora fuera de rango", [{ dayOfWeek: 1, timeSlot: 24 }]],
      ["una hora no entera", [{ dayOfWeek: 1, timeSlot: 13.5 }]],
      ["una hora sin botón en el formulario", [{ dayOfWeek: 1, timeSlot: 14 }]],
      [
        "bloques repetidos",
        [
          { dayOfWeek: 1, timeSlot: 13 },
          { dayOfWeek: 1, timeSlot: 13 },
        ],
      ],
    ])("debería rechazar %s", async (_caso, entries) => {
      const result = await updateUserAvailability(entries);
      expect(result).toEqual({ error: "Campos inválidos" });
      expect(db.$transaction).not.toHaveBeenCalled();
    });

    it("debería devolver error si la transacción falla", async () => {
      vi.mocked(db.$transaction).mockRejectedValue(new Error("db caída"));
      const result = await updateUserAvailability([{ dayOfWeek: 1, timeSlot: 13 }]);
      expect(result).toEqual({ error: "No se pudo guardar el horario" });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("updateUserDescription", () => {
    it("debería actualizar solo al usuario de la sesión y devolver success", async () => {
      vi.mocked(db.user.update).mockResolvedValue({} as any);
      const result = await updateUserDescription({
        description: "Hola",
        whatsapp: "+593987654321",
      });

      expect(result).toEqual({ success: "Información actualizada" });
      expect(db.user.update).toHaveBeenCalledWith({
        where: { id: "user123" },
        data: { description: "Hola", whatsapp: "+593987654321" },
      });
      expect(revalidatePath).toHaveBeenCalledWith("/home/myprofile");
    });

    it("debería devolver error si la base falla", async () => {
      vi.mocked(db.user.update).mockRejectedValue(new Error("db caída"));
      const result = await updateUserDescription({
        description: "Hola",
        whatsapp: "+593987654321",
      });
      expect(result).toEqual({ error: "No se pudo guardar tu información" });
    });
  });

  describe("updateUserModality", () => {
    it("debería guardar la modalidad del usuario de la sesión y revalidar ambos perfiles", async () => {
      vi.mocked(db.user.update).mockResolvedValue({ username: "ana.perez" } as any);
      const result = await updateUserModality({ sessionModality: "IN_PERSON" });

      expect(result).toEqual({ success: "Modalidad actualizada" });
      expect(db.user.update).toHaveBeenCalledWith({
        where: { id: "user123" },
        data: { sessionModality: "IN_PERSON" },
        select: { username: true },
      });
      expect(revalidatePath).toHaveBeenCalledWith("/home/myprofile");
      expect(revalidatePath).toHaveBeenCalledWith("/ana.perez/profile");
    });

    it("debería rechazar sin sesión y no tocar la base", async () => {
      sinSesion();
      const result = await updateUserModality({ sessionModality: "ONLINE" });
      expect(result).toEqual({ error: "Usuario NO AUTORIZADO" });
      expect(db.user.update).not.toHaveBeenCalled();
    });

    it.each([["HYBRID"], [""], [undefined]])(
      "debería rechazar la modalidad no válida %s sin tocar la base",
      async (sessionModality) => {
        const result = await updateUserModality({ sessionModality } as any);
        expect(result).toEqual({ error: "Campos inválidos" });
        expect(db.user.update).not.toHaveBeenCalled();
        expect(revalidatePath).not.toHaveBeenCalled();
      }
    );

    it("debería ignorar un id de usuario enviado por el cliente", async () => {
      vi.mocked(db.user.update).mockResolvedValue({ username: "ana.perez" } as any);
      await updateUserModality({ sessionModality: "BOTH", userId: "otro" } as any);
      expect(db.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "user123" }, data: { sessionModality: "BOTH" } })
      );
    });

    it("debería devolver error si la base falla", async () => {
      vi.mocked(db.user.update).mockRejectedValue(new Error("db caída"));
      const result = await updateUserModality({ sessionModality: "ONLINE" });
      expect(result).toEqual({ error: "No se pudo guardar tu modalidad" });
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });
});

describe("Formulario de disponibilidad - hora de Ecuador", () => {
  const timeOptions = AVAILABILITY_HOURS.map(String);
  const dias = [0, 1, 2, 3, 4, 5, 6];

  it("debería convertir un bloque de Ecuador a UTC al guardar", () => {
    const values = availabilityToFormValues([]);
    values.mondayAvailability = ["8"];
    values.sundayAvailability = ["22"];
    // Lunes 08:00 Ecuador = lunes 13:00 UTC; domingo 22:00 Ecuador = lunes 03:00 UTC.
    expect(formValuesToAvailability(values)).toEqual([
      { dayOfWeek: 1, timeSlot: 13 },
      { dayOfWeek: 1, timeSlot: 3 },
    ]);
  });

  it("debería mostrar un bloque UTC en el día y la hora de Ecuador", () => {
    const values = availabilityToFormValues([{ dayOfWeek: 1, timeSlot: 3 }]);
    expect(values.sundayAvailability).toEqual(["22"]);
    expect(values.mondayAvailability).toEqual([]);
  });

  it("no debería mover ningún bloque al guardar y volver a cargar", () => {
    const values = availabilityToFormValues([]);
    const keys = Object.keys(values) as (keyof typeof values)[];
    for (const key of keys) values[key] = [...timeOptions];

    const guardado = formValuesToAvailability(values);
    expect(guardado).toHaveLength(dias.length * timeOptions.length);

    const recargado = availabilityToFormValues(guardado);
    for (const key of keys) {
      expect([...recargado[key]].sort()).toEqual([...timeOptions].sort());
    }
    // Y una segunda vuelta da exactamente los mismos bloques UTC.
    expect(formValuesToAvailability(recargado).sort(
      (a, b) => a.dayOfWeek * 24 + a.timeSlot - (b.dayOfWeek * 24 + b.timeSlot)
    )).toEqual(guardado.sort(
      (a, b) => a.dayOfWeek * 24 + a.timeSlot - (b.dayOfWeek * 24 + b.timeSlot)
    ));
  });

  it("no debería depender del huso del navegador", () => {
    const tzOriginal = process.env.TZ;
    try {
      process.env.TZ = "Europe/Madrid";
      const values = availabilityToFormValues([]);
      values.fridayAvailability = ["20"];
      // Viernes 20:00 Ecuador = sábado 01:00 UTC, sin importar el huso del proceso.
      expect(formValuesToAvailability(values)).toEqual([{ dayOfWeek: 6, timeSlot: 1 }]);
    } finally {
      process.env.TZ = tzOriginal;
    }
  });

  it("no debería reenviar una fila guardada fuera de los botones, y el servidor debería aceptar el resto", async () => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "user123" } } as any);
    const visible = [
      { dayOfWeek: 1, timeSlot: 13 }, // lunes 08:00
      { dayOfWeek: 1, timeSlot: 3 }, // domingo 22:00
    ];
    const hidden = [
      { dayOfWeek: 1, timeSlot: 14 }, // lunes 09:00
      { dayOfWeek: 1, timeSlot: 4 }, // domingo 23:00
      { dayOfWeek: 0, timeSlot: 11 }, // domingo 06:00
    ];

    const values = availabilityToFormValues([...hidden, ...visible]);
    expect(values.mondayAvailability).toEqual(["8"]);
    expect(values.sundayAvailability).toEqual(["22"]);

    const sent = formValuesToAvailability(values);
    expect(sent).toEqual(visible);
    expect(await updateUserAvailability(sent)).toEqual({ success: "Horario actualizado" });
    expect(db.tutorAvailability.deleteMany).toHaveBeenCalledWith({ where: { tutorId: "user123" } });
  });
});
