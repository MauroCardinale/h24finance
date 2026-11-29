import { createHash } from "node:crypto";
import type { NormalizedArticle, SourceConfig } from "@/lib/types";

const TRACKING_PARAMS = /^(utm_|fbclid|gclid|mc_cid|mc_eid|ref$|ref_src|cmpid|ito$|xtor)/i;

/** Removes tracking parameters, fragments and trailing slashes so the same link dedupes. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
    }
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.slice(0, -1);
    return u.toString();
  } catch {
    return raw.trim();
  }
}

export function urlHash(url: string): string {
  return createHash("sha256").update(canonicalUrl(url)).digest("hex").slice(0, 32);
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ",
};

/** Some feeds give fields as objects ({ _: "text", $: {...} }) or arrays: turn them into plain text. */
export function asText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(" ");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("_" in o) return asText(o._);
    if ("#text" in o) return asText(o["#text"]);
    if ("$" in o && typeof o.$ === "object" && o.$ && "href" in (o.$ as object)) return asText((o.$ as Record<string, unknown>).href);
  }
  return "";
}

/** Strips HTML tags and entities, collapses whitespace. */
export function cleanText(input: unknown): string {
  const html = asText(input);
  if (!html) return "";
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.7 ? cut.slice(0, lastSpace) : cut) + "…";
}

const OPINION_HINTS =
  /\b(opinion|op-ed|commentary|editorial|column|lex|analysis:|opinione|editoriale|commento|kommentar|meinung)\b/i;

export function looksLikeOpinion(title: string, link: string, categories: unknown[] = []): boolean {
  if (OPINION_HINTS.test(title)) return true;
  if (/\/(opinion|opinions|commentary|editorial|commenti|meinung|kommentar)\//i.test(link)) return true;
  return categories.some((c) => OPINION_HINTS.test(asText(c)));
}

export interface RawFeedItem {
  title?: unknown;
  link?: unknown;
  contentSnippet?: unknown;
  content?: unknown;
  summary?: unknown;
  isoDate?: unknown;
  pubDate?: unknown;
  creator?: unknown;
  author?: unknown;
  categories?: unknown[];
}

/**
 * Turns a raw feed item into our standard shape.
 * Returns null for unusable items (no title/link, or older than maxAgeHours).
 */
export function normalizeItem(
  item: RawFeedItem,
  source: SourceConfig,
  opts: { viaGoogleNews: boolean; now?: Date; maxAgeHours?: number } = { viaGoogleNews: false },
): NormalizedArticle | null {
  const now = opts.now ?? new Date();
  const maxAge = opts.maxAgeHours ?? 72;
  let title = cleanText(item.title);
  const link = asText(item.link).trim();
  if (!title || !link) return null;

  // Google News appends " - Source Name" to titles.
  if (opts.viaGoogleNews) title = title.replace(/\s+[-–]\s+[^-–]+$/, "").trim();

  const dateStr = asText(item.isoDate) || asText(item.pubDate);
  const published = dateStr ? new Date(dateStr) : now;
  if (Number.isNaN(published.getTime())) return null;
  if (published.getTime() > now.getTime() + 60 * 60 * 1000) return null; // bogus future date
  if (now.getTime() - published.getTime() > maxAge * 3600 * 1000) return null;

  // Google News "descriptions" are just the title again plus link lists: drop them.
  const rawAbstract = opts.viaGoogleNews
    ? ""
    : cleanText(item.contentSnippet || item.summary || item.content);
  const abstract = rawAbstract && rawAbstract !== title ? truncate(rawAbstract, 600) : null;

  return {
    source_id: source.id,
    url: link,
    url_hash: urlHash(link),
    title: truncate(title, 300),
    abstract,
    language: source.language,
    author: cleanText(item.creator) || cleanText(item.author) || null,
    published_at: published.toISOString(),
    is_opinion: looksLikeOpinion(title, link, Array.isArray(item.categories) ? item.categories : []),
  };
}
