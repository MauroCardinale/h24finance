import Parser from "rss-parser";
import type { NormalizedArticle, SourceConfig } from "@/lib/types";
import { googleNewsUrl } from "@/lib/pipeline/sources";
import { normalizeItem, type RawFeedItem } from "@/lib/pipeline/normalize";

const parser = new Parser();
const USER_AGENT = "Mozilla/5.0 (compatible; h24finance/1.0; personal RSS reader)";

export async function fetchText(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml, text/html;q=0.8" },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchFeedItems(url: string): Promise<RawFeedItem[]> {
  const xml = await fetchText(url);
  const feed = await parser.parseString(xml);
  return (feed.items ?? []) as RawFeedItem[];
}

export interface SourceFetchResult {
  source: SourceConfig;
  status: "ok" | "fallback" | "dead";
  articles: NormalizedArticle[];
  itemCount: number;
  error: string | null;
}

/**
 * Fetches one source: its official feed first, then the Google News fallback
 * if the feed is missing, broken or empty.
 */
export async function fetchSource(source: SourceConfig, now = new Date()): Promise<SourceFetchResult> {
  let feedError: string | null = null;

  if (source.feed_url) {
    try {
      const items = await fetchFeedItems(source.feed_url);
      if (items.length > 0) {
        const articles = items
          .map((i) => normalizeItem(i, source, { viaGoogleNews: false, now }))
          .filter((a): a is NormalizedArticle => a !== null);
        return { source, status: "ok", articles, itemCount: items.length, error: null };
      }
      feedError = "feed vuoto";
    } catch (err) {
      feedError = String((err as Error)?.message ?? err);
    }
  } else {
    feedError = "nessun feed ufficiale";
  }

  if (source.fallback) {
    try {
      const items = await fetchFeedItems(googleNewsUrl(source.fallback, source.language));
      const articles = items
        .map((i) => normalizeItem(i, source, { viaGoogleNews: true, now }))
        .filter((a): a is NormalizedArticle => a !== null);
      return { source, status: "fallback", articles, itemCount: items.length, error: feedError };
    } catch (err) {
      feedError = `${feedError}; fallback: ${String((err as Error)?.message ?? err)}`;
    }
  }

  return { source, status: "dead", articles: [], itemCount: 0, error: feedError };
}

/** Runs fetches with limited parallelism. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
