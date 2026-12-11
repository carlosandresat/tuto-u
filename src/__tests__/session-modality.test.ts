import { describe, expect, expectTypeOf, it } from "vitest";
import type { SessionModality as PrismaSessionModality } from "@/generated/prisma/client";
import {
  DEFAULT_SESSION_MODALITY,
  SESSION_MODALITIES,
  SESSION_MODALITY_DESCRIPTIONS,
  SESSION_MODALITY_LABELS,
  allowsInPerson,
  allowsOnline,
  allowsSessionMode,
  forcedOnlineValue,
  isSessionModality,
  modalityMismatchMessage,
  type SessionModality,
} from "@/lib/session-modality";

describe("lib/session-modality", () => {
  it("debería listar las tres modalidades del enum de la base", () => {
    expect(SESSION_MODALITIES).toEqual(["ONLINE", "IN_PERSON", "BOTH"]);
  });

  it("debería coincidir con el tipo que genera Prisma", () => {
    expectTypeOf<SessionModality>().toEqualTypeOf<PrismaSessionModality>();
  });

  it("debería usar BOTH por defecto, igual que la columna", () => {
    expect(DEFAULT_SESSION_MODALITY).toBe("BOTH");
  });

  it("debería mostrar en español cada modalidad", () => {
    expect(SESSION_MODALITY_LABELS).toEqual({
      ONLINE: "Solo online",
      IN_PERSON: "Solo presencial",
      BOTH: "Online y presencial",
    });
  });

  it("debería tener una descripción no vacía para cada modalidad", () => {
    for (const modality of SESSION_MODALITIES) {
      expect(SESSION_MODALITY_DESCRIPTIONS[modality].length).toBeGreaterThan(0);
    }
  });

  it("debería reconocer solo las modalidades válidas", () => {
    for (const modality of SESSION_MODALITIES) {
      expect(isSessionModality(modality)).toBe(true);
    }
    expect(isSessionModality("online")).toBe(false);
    expect(isSessionModality("PRESENCIAL")).toBe(false);
    expect(isSessionModality("")).toBe(false);
    expect(isSessionModality(undefined)).toBe(false);
    expect(isSessionModality(null)).toBe(false);
    expect(isSessionModality(1)).toBe(false);
  });

  it("debería permitir online solo a ONLINE y BOTH", () => {
    expect(allowsOnline("ONLINE")).toBe(true);
    expect(allowsOnline("BOTH")).toBe(true);
    expect(allowsOnline("IN_PERSON")).toBe(false);
  });

  it("debería permitir presencial solo a IN_PERSON y BOTH", () => {
    expect(allowsInPerson("IN_PERSON")).toBe(true);
    expect(allowsInPerson("BOTH")).toBe(true);
    expect(allowsInPerson("ONLINE")).toBe(false);
  });

  it("debería validar el valor de online contra la modalidad", () => {
    expect(allowsSessionMode("ONLINE", true)).toBe(true);
    expect(allowsSessionMode("ONLINE", false)).toBe(false);
    expect(allowsSessionMode("IN_PERSON", true)).toBe(false);
    expect(allowsSessionMode("IN_PERSON", false)).toBe(true);
    expect(allowsSessionMode("BOTH", true)).toBe(true);
    expect(allowsSessionMode("BOTH", false)).toBe(true);
  });

  it("debería forzar el valor de online solo cuando la modalidad es fija", () => {
    expect(forcedOnlineValue("ONLINE")).toBe(true);
    expect(forcedOnlineValue("IN_PERSON")).toBe(false);
    expect(forcedOnlineValue("BOTH")).toBeNull();
  });

  it("debería ser coherente el valor forzado con allowsSessionMode", () => {
    for (const modality of SESSION_MODALITIES) {
      const forced = forcedOnlineValue(modality);
      if (forced !== null) {
        expect(allowsSessionMode(modality, forced)).toBe(true);
        expect(allowsSessionMode(modality, !forced)).toBe(false);
      }
    }
  });

  it("debería devolver el mensaje de error en español según la modalidad", () => {
    expect(modalityMismatchMessage("ONLINE")).toBe("Este tutor solo ofrece tutorías online");
    expect(modalityMismatchMessage("IN_PERSON")).toBe(
      "Este tutor solo ofrece tutorías presenciales",
    );
    expect(modalityMismatchMessage("BOTH")).toBeNull();
  });
});
