import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fetchSource } from "@/lib/pipeline/feeds";
import type { SourceConfig } from "@/lib/types";

const feed = readFileSync("tests/fixtures/feed.xml", "utf8");
const gnews = readFileSync("tests/fixtures/google-news.xml", "utf8");
const now = new Date("2026-11-28T10:00:00Z");
const base: SourceConfig = {
  id: "s", name: "S", feed_url: "https://example.com/rss", fallback: "site:example.com", category: "finance_intl",
  tier: 1, language: "en", paywall: true, full_text: false, enabled: true,
};

function mockFetch(handler: (url: string) => { status: number; body: string }) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const r = handler(String(url));
    return new Response(r.body, { status: r.status });
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe("fetchSource", () => {
  it("uses the official feed when it works", async () => {
    mockFetch(() => ({ status: 200, body: feed }));
    const r = await fetchSource(base, now);
    expect(r.status).toBe("ok");
    expect(r.itemCount).toBe(3);
    expect(r.articles.map((a) => a.title)).toEqual(["ECB keeps rates unchanged & signals patience", "Opinion: Why the ECB should cut"]);
    expect(r.articles[1].is_opinion).toBe(true);
  });

  it("falls back to Google News when the feed is dead", async () => {
    mockFetch((url) => (url.includes("news.google.com") ? { status: 200, body: gnews } : { status: 404, body: "" }));
    const r = await fetchSource(base, now);
    expect(r.status).toBe("fallback");
    expect(r.error).toContain("HTTP 404");
    expect(r.articles[0].title).toBe("UniCredit raises bid for Banco BPM");
  });

  it("uses the fallback directly when there is no official feed", async () => {
    mockFetch(() => ({ status: 200, body: gnews }));
    const r = await fetchSource({ ...base, feed_url: null }, now);
    expect(r.status).toBe("fallback");
  });

  it("reports dead when both fail", async () => {
    mockFetch(() => ({ status: 500, body: "" }));
    const r = await fetchSource(base, now);
    expect(r.status).toBe("dead");
    expect(r.articles).toEqual([]);
  });
});
