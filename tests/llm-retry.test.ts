import { describe, expect, it } from "vitest";
import { retryDelayMs } from "@/lib/llm";

describe("rate-limit handling", () => {
  it("reads the wait time Gemini asks for", () => {
    expect(retryDelayMs("Quota exceeded … Please retry in 40.348066173s.")).toBe(40849);
    expect(retryDelayMs('{"retryDelay":"12s"}')).toBe(12500);
    expect(retryDelayMs("other error")).toBeNull();
  });
});

import { pickNewest } from "@/lib/llm";

describe("model auto-selection", () => {
  const names = ["models/gemini-2.5-flash", "models/gemini-3.8-flash", "models/gemini-3.8-flash-lite",
    "models/gemini-3.10-flash", "models/gemini-3.8-pro", "models/gemini-3.8-flash-preview-tts"];
  it("picks the newest plain flash / flash-lite model", () => {
    expect(pickNewest(names, "smart")).toBe("gemini-3.10-flash");
    expect(pickNewest(names, "fast")).toBe("gemini-3.8-flash-lite");
    expect(pickNewest(["models/text-embedding"], "smart")).toBeNull();
  });
});

import { rankedCandidates } from "@/lib/llm";

describe("backup models when one is busy", () => {
  it("orders same family newest first, then the other family", () => {
    const names = ["models/gemini-3.8-flash", "models/gemini-3.5-flash", "models/gemini-3.8-flash-lite", "models/gemini-3.8-pro"];
    expect(rankedCandidates(names, "smart")).toEqual(["gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.8-flash-lite"]);
    expect(rankedCandidates(names, "fast")[0]).toBe("gemini-3.8-flash-lite");
  });
});

import { tryOrder } from "@/lib/llm";

describe("busy models are tried last", () => {
  it("keeps the preferred model first unless it was busy recently", () => {
    expect(tryOrder("a", ["a", "b", "c"], () => false)).toEqual(["a", "b", "c"]);
    expect(tryOrder("a", ["b", "c", "b"], (m) => m === "a")).toEqual(["b", "c", "a"]);
  });
});
