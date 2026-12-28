import { describe, expect, it } from "vitest";
import { isSuspended } from "@/lib/account-status";

const NOW = new Date("2027-01-10T15:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe("isSuspended", () => {
  it.each([
    ["una cuenta sin suspensión", null, null, false],
    ["una suspensión sin fecha final", at(-60), null, true],
    ["una suspensión que termina después", at(-60), at(1), true],
    ["una suspensión que termina justo ahora", at(-60), at(0), false],
    ["una suspensión vencida", at(-60), at(-1), false],
  ])("debería evaluar %s", (_caso, suspendedAt, suspendedUntil, expected) => {
    expect(isSuspended({ suspendedAt, suspendedUntil }, NOW)).toBe(expected);
  });
});
