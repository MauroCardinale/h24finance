import { describe, expect, it } from "vitest";
import { retryDelayMs } from "@/lib/llm";

describe("rate-limit handling", () => {
  it("reads the wait time Gemini asks for", () => {
    expect(retryDelayMs("Quota exceeded … Please retry in 40.348066173s.")).toBe(40849);
    expect(retryDelayMs('{"retryDelay":"12s"}')).toBe(12500);
    expect(retryDelayMs("other error")).toBeNull();
  });
});
