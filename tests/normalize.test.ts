import { describe, expect, it } from "vitest";
import { canonicalUrl, cleanText, normalizeItem, urlHash } from "@/lib/pipeline/normalize";
import type { SourceConfig } from "@/lib/types";

const source: SourceConfig = {
  id: "test", name: "Test", feed_url: "https://example.com/rss", fallback: null, category: "finance_intl",
  tier: 1, language: "en", paywall: false, full_text: false, enabled: true,
};
const now = new Date("2026-11-28T10:00:00Z");

describe("normalization", () => {
  it("canonical URLs strip tracking params, www and trailing slash", () => {
    expect(canonicalUrl("https://www.Example.com/a/?utm_source=x&id=3#top")).toBe("https://example.com/a?id=3");
    expect(urlHash("https://example.com/a?utm_medium=rss")).toBe(urlHash("https://www.example.com/a/"));
  });

  it("cleans HTML and entities", () => {
    expect(cleanText("<p>M&amp;A <b>boom</b></p>\n  ")).toBe("M&A boom");
  });

  it("normalizes a feed item", () => {
    const a = normalizeItem(
      { title: "ECB holds", link: "https://example.com/x", contentSnippet: "Rates unchanged at 2%.", isoDate: "2026-11-28T08:00:00Z" },
      source, { viaGoogleNews: false, now },
    );
    expect(a).toMatchObject({ source_id: "test", title: "ECB holds", abstract: "Rates unchanged at 2%.", is_opinion: false });
  });

  it("drops items older than 72h, without link, or dated in the future", () => {
    const old = normalizeItem({ title: "x", link: "https://e.com/1", isoDate: "2026-11-20T00:00:00Z" }, source, { viaGoogleNews: false, now });
    const noLink = normalizeItem({ title: "x", isoDate: "2026-11-28T08:00:00Z" }, source, { viaGoogleNews: false, now });
    const future = normalizeItem({ title: "x", link: "https://e.com/2", isoDate: "2026-12-05T00:00:00Z" }, source, { viaGoogleNews: false, now });
    expect([old, noLink, future]).toEqual([null, null, null]);
  });

  it("removes the ' - Source' suffix from Google News titles and ignores their descriptions", () => {
    const a = normalizeItem(
      { title: "UniCredit raises bid - Reuters", link: "https://news.google.com/rss/articles/1", contentSnippet: "UniCredit raises bid", isoDate: "2026-11-28T09:00:00Z" },
      source, { viaGoogleNews: true, now },
    );
    expect(a?.title).toBe("UniCredit raises bid");
    expect(a?.abstract).toBeNull();
  });

  it("flags opinion pieces", () => {
    const a = normalizeItem({ title: "Opinion: rates are too high", link: "https://e.com/3", isoDate: "2026-11-28T08:00:00Z" }, source, { viaGoogleNews: false, now });
    const b = normalizeItem({ title: "Rates", link: "https://e.com/opinion/rates", isoDate: "2026-11-28T08:00:00Z" }, source, { viaGoogleNews: false, now });
    expect(a?.is_opinion).toBe(true);
    expect(b?.is_opinion).toBe(true);
  });
});

describe("odd feed formats", () => {
  it("handles fields given as objects or arrays (e.g. Il Sole 24 Ore)", () => {
    const weird = Object.assign(Object.create(null), { _: "Mercati", $: { domain: "x" } });
    const a = normalizeItem(
      { title: { _: "Borsa: Milano chiude in rialzo" }, link: ["https://e.com/a"], isoDate: "2026-11-28T08:00:00Z", categories: [weird] },
      source, { viaGoogleNews: false, now },
    );
    expect(a?.title).toBe("Borsa: Milano chiude in rialzo");
    expect(a?.url).toBe("https://e.com/a");
  });
});
