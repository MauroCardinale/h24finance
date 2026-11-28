import { describe, expect, it } from "vitest";
import { matchesWatchlist, rankScore, type RankInput } from "@/lib/pipeline/rank";

const now = new Date("2026-11-28T10:00:00Z");
const base: RankInput = {
  source_count: 1, best_tier: 2, impact: 1, is_opinion: false,
  last_seen_at: "2026-11-28T09:00:00Z", title: "Some company news", tags: [],
};

describe("ranking", () => {
  it("more sources, better tier and higher impact rank higher", () => {
    const s = rankScore(base, now, []);
    expect(rankScore({ ...base, source_count: 5 }, now, [])).toBeGreaterThan(s);
    expect(rankScore({ ...base, best_tier: 1 }, now, [])).toBeGreaterThan(s);
    expect(rankScore({ ...base, impact: 3 }, now, [])).toBeGreaterThan(s);
  });

  it("older stories decay (half every ~12h)", () => {
    const fresh = rankScore(base, now, []);
    const old = rankScore({ ...base, last_seen_at: "2026-11-27T21:00:00Z" }, now, []);
    expect(old / fresh).toBeCloseTo(0.5, 1);
  });

  it("opinion pieces are down-weighted", () => {
    expect(rankScore({ ...base, is_opinion: true }, now, [])).toBeLessThan(rankScore(base, now, []));
  });

  it("watchlist matches boost the score; short terms match whole words only", () => {
    expect(rankScore({ ...base, tags: ["Italy"] }, now, ["Italy"])).toBeGreaterThan(rankScore(base, now, ["Italy"]));
    expect(matchesWatchlist({ title: "Big M&A wave", tags: [] }, ["M&A"])).toBe(true);
    expect(matchesWatchlist({ title: "VC funding", tags: [] }, ["VC"])).toBe(true);
    expect(matchesWatchlist({ title: "Advice on savings", tags: [] }, ["VC"])).toBe(false);
  });
});
