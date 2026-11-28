import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseSources, googleNewsUrl } from "@/lib/pipeline/sources";

describe("sources.yaml", () => {
  it("the real file is valid and has at least 15 sources", () => {
    const sources = parseSources(readFileSync("sources.yaml", "utf8"));
    expect(sources.length).toBeGreaterThanOrEqual(15);
    for (const s of sources) expect(s.feed_url || s.fallback).toBeTruthy();
  });

  it("never reads full text of paywalled sources, even if the file asks", () => {
    const [s] = parseSources(`sources:
  - { id: x, name: X, feed_url: "https://x.com/rss", category: finance_intl, tier: 1, language: en, paywall: true, full_text: true }`);
    expect(s.full_text).toBe(false);
  });

  it("rejects duplicate ids and bad categories", () => {
    const dup = `sources:
  - { id: a, name: A, feed_url: "https://a.com/rss", category: italy, tier: 2, language: it }
  - { id: a, name: B, feed_url: "https://b.com/rss", category: italy, tier: 2, language: it }`;
    expect(() => parseSources(dup)).toThrow(/duplicato/);
    expect(() => parseSources(`sources:
  - { id: a, name: A, feed_url: "https://a.com/rss", category: gossip, tier: 2, language: it }`)).toThrow(/non valido/);
  });

  it("requires a feed or a fallback", () => {
    expect(() => parseSources(`sources:
  - { id: a, name: A, feed_url: "", category: italy, tier: 2, language: it }`)).toThrow(/né feed_url né fallback/);
  });

  it("builds a Google News URL restricted to the last day", () => {
    const url = googleNewsUrl("site:reuters.com business", "en");
    expect(url).toContain("news.google.com/rss/search");
    expect(decodeURIComponent(url)).toContain("site:reuters.com business when:1d");
    expect(googleNewsUrl("site:ilsole24ore.com", "it")).toContain("hl=it&gl=IT");
  });
});
