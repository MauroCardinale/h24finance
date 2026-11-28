import { describe, expect, it } from "vitest";
import { parseBriefRequest } from "@/lib/brief/parse-request";

describe("free-text brief requests", () => {
  it("understands time windows in Italian and English", () => {
    expect(parseBriefRequest("cosa è successo nelle ultime 6 ore?")).toEqual({ windowHours: 6, topic: null });
    expect(parseBriefRequest("what happened in the last 2 hours")).toEqual({ windowHours: 2, topic: null });
    expect(parseBriefRequest("ultimi 3 giorni").windowHours).toBe(72);
    expect(parseBriefRequest("ultime 10 ore").windowHours).toBe(12);
  });

  it("understands topic briefs", () => {
    expect(parseBriefRequest("brief su BCE")).toEqual({ windowHours: 24, topic: "BCE" });
    expect(parseBriefRequest("brief on European fintech")).toEqual({ windowHours: 24, topic: "European fintech" });
    expect(parseBriefRequest("brief su fintech italiane ultime 12 ore")).toEqual({ windowHours: 12, topic: "fintech italiane" });
  });
});
