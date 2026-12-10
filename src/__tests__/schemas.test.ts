import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  LoginSchema,
  RegisterSchema,
  ResetSchema,
  IndividualSessionRequestSchema,
  ProfileSessionRequestSchema,
  VerificationCodeSchema,
  SessionReportSchema,
  RateSessionActionSchema,
  TutorAvailabilityEntriesSchema,
  UserModalitySchema,
} from "@/schemas/index";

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
      });
      expect(result.success).toBe(true);
    });

    it("debería rechazar nombres muy cortos o largos", () => {
      const resultShort = RegisterSchema.safeParse({
        firstname: "Ju",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "securepassword",
      });
      expect(resultShort.success).toBe(false);

      const resultLong = RegisterSchema.safeParse({
        firstname: "JuanJuanJuanJuanJuanJuanJuan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "securepassword",
      });
      expect(resultLong.success).toBe(false);
    });

    it("debería rechazar contraseñas fuera del rango de 8 a 16 caracteres", () => {
      const resultShort = RegisterSchema.safeParse({
        firstname: "Juan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "short",
      });
      expect(resultShort.success).toBe(false);

      const resultLong = RegisterSchema.safeParse({
        firstname: "Juan",
        lastname: "Perez",
        email: "juan.perez@yachaytech.edu.ec",
        password: "contrasenademasiadolargaparaelregistro",
      });
      expect(resultLong.success).toBe(false);
    });
  });

  describe("IndividualSessionRequestSchema", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("debería fallar si la tutoría se solicita para hoy con menos de 8 horas de anticipación", () => {
      // Configuramos el sistema a las 10:00 AM (hora de Ecuador) del 30 de Mayo de 2026
      const systemTime = new Date("2026-05-30T10:00:00-05:00");
      vi.setSystemTime(systemTime);

      const result = IndividualSessionRequestSchema.safeParse({
        date: new Date("2026-05-30T00:00:00"), // Hoy
        course: "Física 2",
        time: "17:00", // 17:00 es 7 horas después de las 10:00 -> Debería fallar
        tutor: "tutor_id_123",
        duration: "60",
        topic: "Leyes de Newton",
        place: "Biblioteca",
        isOnline: false,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors.some(e => e.message === "Debes solicitar la tutoría con 8 horas de anticipación")).toBe(true);
      }
    });

    it("debería pasar si la tutoría se solicita para hoy con más de 8 horas de anticipación", () => {
      // Configuramos el sistema a las 10:00 AM del 30 de Mayo de 2026
      const systemTime = new Date("2026-05-30T10:00:00-05:00");
      vi.setSystemTime(systemTime);

      const result = IndividualSessionRequestSchema.safeParse({
        date: new Date("2026-05-30T00:00:00"), // Hoy
        course: "Física 2",
        time: "19:00", // 19:00 es 9 horas después de las 10:00 -> Debería pasar
        tutor: "tutor_id_123",
        duration: "60",
        topic: "Leyes de Newton",
        place: "Biblioteca",
        isOnline: false,
      });

      expect(result.success).toBe(true);
    });

    it("debería pasar si la tutoría se solicita para una fecha posterior", () => {
      // Configuramos el sistema a las 10:00 AM del 30 de Mayo de 2026
      const systemTime = new Date("2026-05-30T10:00:00-05:00");
      vi.setSystemTime(systemTime);

      const result = IndividualSessionRequestSchema.safeParse({
        date: new Date("2026-05-31T00:00:00"), // Mañana
        course: "Física 2",
        time: "10:00", // La misma hora, pero de mañana -> Debería pasar
        tutor: "tutor_id_123",
        duration: "60",
        topic: "Leyes de Newton",
        place: "Biblioteca",
        isOnline: false,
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

  describe("ProfileSessionRequestSchema", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-05-30T10:00:00-05:00"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const base = {
      date: new Date("2026-05-31T00:00:00"),
      course: "Física 2",
      time: "10:00",
      duration: "60",
      place: "Biblioteca",
      isOnline: false,
    };

    it("debería rechazar un tema de más de 100 caracteres, igual que la acción", () => {
      const result = ProfileSessionRequestSchema.safeParse({ ...base, topic: "a".repeat(101) });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toBe("Máximo 100 caracteres");
      }
    });

    it("debería aceptar un tema de 100 caracteres", () => {
      const result = ProfileSessionRequestSchema.safeParse({ ...base, topic: "a".repeat(100) });
      expect(result.success).toBe(true);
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

    it("debería rechazar bloques repetidos", () => {
      const entry = { dayOfWeek: 1, timeSlot: 13 };
      expect(TutorAvailabilityEntriesSchema.safeParse([entry, entry]).success).toBe(false);
    });

    it("debería aceptar una lista vacía y una lista válida", () => {
      expect(TutorAvailabilityEntriesSchema.safeParse([]).success).toBe(true);
      expect(
        TutorAvailabilityEntriesSchema.safeParse([
          { dayOfWeek: 1, timeSlot: 13 },
          { dayOfWeek: 1, timeSlot: 15 },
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
