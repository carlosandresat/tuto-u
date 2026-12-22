import { describe, it, expect } from "vitest";
import { SEMESTER_START, SEMESTER_START_LABEL, getTimeRemaining } from "@/lib/semester-countdown";

describe("lib/semester-countdown", () => {
  const start = SEMESTER_START.getTime();

  it("debería apuntar a las 07:00 de Ecuador del 15 de febrero de 2027", () => {
    expect(SEMESTER_START.toISOString()).toBe("2027-02-15T12:00:00.000Z");
    expect(SEMESTER_START_LABEL).toBe("lunes 15 de febrero de 2027 - 07:00");
  });

  it("debería desglosar el tiempo restante", () => {
    const ms = (((2 * 24 + 3) * 60 + 4) * 60 + 5) * 1000;
    expect(getTimeRemaining(SEMESTER_START, start - ms)).toEqual({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
    });
  });

  it("debería devolver null al llegar la fecha y después, nunca ceros ni negativos", () => {
    expect(getTimeRemaining(SEMESTER_START, start - 1000)).not.toBeNull();
    expect(getTimeRemaining(SEMESTER_START, start)).toBeNull();
    expect(getTimeRemaining(SEMESTER_START, start + 86_400_000)).toBeNull();
  });
});
