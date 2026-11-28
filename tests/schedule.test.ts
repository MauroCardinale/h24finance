import { describe, expect, it } from "vitest";
import { localParts, morningPlan } from "@/lib/schedule";

describe("morning brief schedule (Europe/Rome)", () => {
  it("is due at 07:05 Rome time in winter (UTC+1)", () => {
    const plan = morningPlan(new Date("2026-12-01T06:05:00Z"), "Europe/Rome", "07:00:00");
    expect(plan).toMatchObject({ due: true, localDate: "2026-12-01", weekend: false, windowHours: 24 });
    expect(morningPlan(new Date("2026-12-01T05:50:00Z"), "Europe/Rome", "07:00").due).toBe(false);
  });

  it("handles summer time (UTC+2)", () => {
    expect(morningPlan(new Date("2026-07-01T05:05:00Z"), "Europe/Rome", "07:00").due).toBe(true);
    expect(morningPlan(new Date("2026-07-01T04:55:00Z"), "Europe/Rome", "07:00").due).toBe(false);
  });

  it("uses a 72h window on Monday and a weekend recap on Sat/Sun", () => {
    expect(morningPlan(new Date("2026-11-30T07:00:00Z"), "Europe/Rome", "07:00").windowHours).toBe(72);
    expect(morningPlan(new Date("2026-11-28T07:00:00Z"), "Europe/Rome", "07:00")).toMatchObject({ weekend: true, windowHours: 48 });
  });

  it("local date follows the time zone, not UTC", () => {
    expect(localParts(new Date("2026-12-31T23:30:00Z"), "Europe/Rome").date).toBe("2027-01-01");
  });
});
