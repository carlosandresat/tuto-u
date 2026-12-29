import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  NewPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResetSchema,
  SlotSessionRequestSchema,
  VerificationCodeSchema,
  SessionReportSchema,
  RateSessionActionSchema,
  TutorAvailabilityEntriesSchema,
  UserModalitySchema,
} from "@/schemas/index";
import { appSlotToUtcSlot } from "@/lib/app-time";
import { AVAILABILITY_HOURS } from "@/lib/booking-rules";

describe("Schemas de Validación", () => {
  describe("LoginSchema", () => {
    it("debería aceptar un correo válido de Yachay Tech", () => {
      const result = LoginSchema.safeParse({
        email: "juan.perez@yachaytech.edu.ec",
        password: "password123",
      });
      expect(result.success).toBe(true);
    });

    it("debería rechazar correos que no sean de Yachay Tech", () => {
      const result = LoginSchema.safeParse({
        email: "juan.perez@gmail.com",
        password: "password123",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toBe(
          "El correo debe terminar con @yachaytech.edu.ec"
        );
      }
    });

    it("debería rechazar si la contraseña está vacía", () => {
      const result = LoginSchema.safeParse({
        email: "juan.perez@yachaytech.edu.ec",
        password: "",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("normalización del correo", () => {
    // El correo se guarda y se busca en minúsculas: `Ana@...` y `ana@...`
    // tienen que ser la misma cuenta en login, registro y recuperación.
    const MIXED = "  Ana.Lopez@YachayTech.EDU.EC ";
    const NORMALIZED = "ana.lopez@yachaytech.edu.ec";

    it("LoginSchema debería devolver el correo sin espacios y en minúsculas", () => {
      const result = LoginSchema.safeParse({ email: MIXED, password: "password123" });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.email).toBe(NORMALIZED);
    });

    it("RegisterSchema debería devolver el correo sin espacios y en minúsculas", () => {
      const result = RegisterSchema.safeParse({
        firstname: "Ana",
        lastname: "Lopez",
        email: MIXED,
        password: "password123",
        acceptTerms: true,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.email).toBe(NORMALIZED);
    });

    it("ResetSchema debería devolver el correo sin espacios y en minúsculas", () => {
      const result = ResetSchema.safeParse({ email: MIXED });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.email).toBe(NORMALIZED);
    });

    it("debería seguir rechazando dominios ajenos escritos en mayúsculas", () => {
      const result = LoginSchema.safeParse({
        email: "Ana.Lopez@GMAIL.com",
        password: "password123",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("RegisterSchema", () => {
    it("debería aceptar un registro válido", () => {
      const result = RegisterSchema.safeParse({
        firstname: "Juan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "securepassword",
        acceptTerms: true,
      });
      expect(result.success).toBe(true);
    });

    it("debería rechazar nombres muy cortos o largos", () => {
      const resultShort = RegisterSchema.safeParse({
        firstname: "Ju",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "securepassword",
        acceptTerms: true,
      });
      expect(resultShort.success).toBe(false);

      const resultLong = RegisterSchema.safeParse({
        firstname: "JuanJuanJuanJuanJuanJuanJuan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "securepassword",
        acceptTerms: true,
      });
      expect(resultLong.success).toBe(false);
    });

    it("debería rechazar contraseñas fuera del rango de 8 a 64 caracteres", () => {
      const resultShort = RegisterSchema.safeParse({
        firstname: "Juan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "short",
        acceptTerms: true,
      });
      expect(resultShort.success).toBe(false);

      const resultLong = RegisterSchema.safeParse({
        firstname: "Juan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "a".repeat(65),
        acceptTerms: true,
      });
      expect(resultLong.success).toBe(false);
    });

    it("debería aceptar una frase larga al registrarse y al cambiar la contraseña", () => {
      const password = "a".repeat(64);
      expect(RegisterSchema.shape.password.safeParse(password).success).toBe(true);
      expect(NewPasswordSchema.safeParse({ password }).success).toBe(true);
    });

    it("debería rechazar una contraseña que bcrypt recortaría", () => {
      // 40 caracteres, pero 80 bytes: sin el límite, los últimos 4 no contarían.
      expect(NewPasswordSchema.safeParse({ password: "ñ".repeat(40) }).success).toBe(false);
      expect(NewPasswordSchema.safeParse({ password: "ñ".repeat(36) }).success).toBe(true);
    });

    it("debería rechazar un registro sin aceptar los términos", () => {
      const data = {
        firstname: "Juan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "securepassword",
      };

      for (const input of [data, { ...data, acceptTerms: false }]) {
        const result = RegisterSchema.safeParse(input);
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.flatten().fieldErrors).toEqual({
            acceptTerms: ["Debes aceptar los Términos y la Política de Privacidad"],
          });
        }
      }
    });
  });

  describe("SlotSessionRequestSchema", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      // 10:00 en Ecuador del 30 de mayo de 2026.
      vi.setSystemTime(new Date("2026-05-30T10:00:00-05:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const base = {
      course: "7",
      tutor: "tutor_id_123",
      duration: "60",
      topic: "Leyes de Newton",
      place: "Biblioteca",
      isOnline: false,
    };

    it("debería fallar con menos de 3 horas de anticipación", () => {
      // 12:59 en Ecuador: un minuto menos de 3 horas.
      const result = SlotSessionRequestSchema.safeParse({
        ...base,
        slot: "2026-05-30T17:59:00.000Z",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0]).toMatchObject({
          message: "Debes solicitar la tutoría con 3 horas de anticipación",
          path: ["slot"],
        });
      }
    });

    it("debería pasar justo con 3 horas de anticipación", () => {
      // 13:00 en Ecuador.
      const result = SlotSessionRequestSchema.safeParse({
        ...base,
        slot: "2026-05-30T18:00:00.000Z",
      });

      expect(result.success).toBe(true);
    });

    it("debería pedir un horario, un tutor y una duración", () => {
      const result = SlotSessionRequestSchema.safeParse({
        ...base,
        slot: "",
        tutor: "",
        duration: "",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors.map((e) => e.message)).toEqual(
          expect.arrayContaining([
            "Tienes que escoger un horario.",
            "Tienes que escoger un tutor.",
            "Tienes que escoger una duración.",
          ])
        );
      }
    });

    it("debería rechazar un tema de más de 100 caracteres, igual que la acción", () => {
      const result = SlotSessionRequestSchema.safeParse({
        ...base,
        slot: "2026-05-31T15:00:00.000Z",
        topic: "a".repeat(101),
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toBe("Máximo 100 caracteres");
      }
    });

    it("debería aceptar un tema de 100 caracteres", () => {
      const result = SlotSessionRequestSchema.safeParse({
        ...base,
        slot: "2026-05-31T15:00:00.000Z",
        topic: "a".repeat(100),
      });
      expect(result.success).toBe(true);
    });
  });

  describe("VerificationCodeSchema", () => {
    it("debería aceptar un código de 6 dígitos", () => {
      const result = VerificationCodeSchema.safeParse({ code: "123456" });
      expect(result.success).toBe(true);
    });

    it("debería aceptar un código con ceros a la izquierda", () => {
      const result = VerificationCodeSchema.safeParse({ code: "012345" });
      expect(result.success).toBe(true);
    });

    it("debería recortar espacios en blanco antes de validar", () => {
      const result = VerificationCodeSchema.safeParse({ code: " 123456 " });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.code).toBe("123456");
      }
    });

    it("debería rechazar un código con menos de 6 dígitos", () => {
      const result = VerificationCodeSchema.safeParse({ code: "12345" });
      expect(result.success).toBe(false);
    });

    it("debería rechazar un código con más de 6 dígitos", () => {
      const result = VerificationCodeSchema.safeParse({ code: "1234567" });
      expect(result.success).toBe(false);
    });

    it("debería rechazar caracteres no numéricos", () => {
      const result = VerificationCodeSchema.safeParse({ code: "abcdef" });
      expect(result.success).toBe(false);
    });

    it("debería rechazar dígitos separados por espacios internos", () => {
      const result = VerificationCodeSchema.safeParse({ code: "12 34 56" });
      expect(result.success).toBe(false);
    });
  });

  describe("SessionReportSchema", () => {
    it("debería rechazar una descripción vacía o solo con espacios", () => {
      expect(SessionReportSchema.safeParse({ description: "   " }).success).toBe(false);
    });

    it("debería aceptar una descripción válida", () => {
      expect(SessionReportSchema.safeParse({ description: "No se presentó" }).success).toBe(true);
    });
  });

  describe("RateSessionActionSchema", () => {
    it("debería rechazar una nota fuera de 0–5", () => {
      expect(RateSessionActionSchema.safeParse({ sessionId: 1, rate: 9.9 }).success).toBe(false);
    });

    it("debería rechazar un id de sesión inválido", () => {
      expect(RateSessionActionSchema.safeParse({ sessionId: -1, rate: 4 }).success).toBe(false);
    });

    it("debería aceptar una calificación válida", () => {
      expect(
        RateSessionActionSchema.safeParse({ sessionId: 7, rate: 4.5, comment: "Muy clara" }).success
      ).toBe(true);
    });
  });

  describe("TutorAvailabilityEntriesSchema", () => {
    it("debería rechazar un día fuera de 0–6", () => {
      expect(TutorAvailabilityEntriesSchema.safeParse([{ dayOfWeek: 99, timeSlot: 8 }]).success).toBe(false);
    });

    it("debería rechazar horas repetidas", () => {
      const entry = { dayOfWeek: 1, timeSlot: 13 };
      expect(TutorAvailabilityEntriesSchema.safeParse([entry, entry]).success).toBe(false);
    });

    it("debería aceptar todas las horas que ofrece el formulario, cualquier día", () => {
      const entries = [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) =>
        AVAILABILITY_HOURS.map((timeSlot) => appSlotToUtcSlot({ dayOfWeek, timeSlot }))
      );
      expect(entries).toHaveLength(112);
      expect(TutorAvailabilityEntriesSchema.safeParse(entries).success).toBe(true);
    });

    it.each([
      ["las 06:00 de Ecuador", { dayOfWeek: 1, timeSlot: 11 }],
      ["las 07:00 de Ecuador", { dayOfWeek: 1, timeSlot: 12 }],
      ["la medianoche de Ecuador", { dayOfWeek: 1, timeSlot: 5 }],
    ])("debería rechazar %s, que el formulario no ofrece", (_caso, entry) => {
      expect(TutorAvailabilityEntriesSchema.safeParse([entry]).success).toBe(false);
    });

    it("debería aceptar una lista vacía y una lista válida", () => {
      expect(TutorAvailabilityEntriesSchema.safeParse([]).success).toBe(true);
      expect(
        TutorAvailabilityEntriesSchema.safeParse([
          { dayOfWeek: 1, timeSlot: 13 },
          { dayOfWeek: 1, timeSlot: 14 },
        ]).success
      ).toBe(true);
    });
  });

  describe("UserModalitySchema", () => {
    it.each([["ONLINE"], ["IN_PERSON"], ["BOTH"]])(
      "debería aceptar la modalidad %s",
      (sessionModality) => {
        expect(UserModalitySchema.safeParse({ sessionModality }).success).toBe(true);
      }
    );

    it("debería rechazar una modalidad desconocida", () => {
      expect(UserModalitySchema.safeParse({ sessionModality: "HYBRID" }).success).toBe(false);
    });

    it("debería pedir una modalidad cuando falta", () => {
      const result = UserModalitySchema.safeParse({});
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toBe("Escoge una modalidad");
      }
    });
  });
});
