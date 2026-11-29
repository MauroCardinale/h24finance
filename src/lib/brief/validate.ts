import { CATEGORIES, type Category } from "@/lib/types";
import type {
  BriefExtra, BriefItem, BriefSection, Citation, LlmBrief, LlmBriefItem,
} from "@/lib/brief/types";

export interface StoryContext {
  id: number;
  category: Category | null;
  single_source: boolean;
  is_opinion: boolean;
  /** Articles of this story that were shown to the LLM. */
  citations: Citation[];
  /** Titles + texts the LLM saw for this story: numbers and dates must come from here. */
  source_text?: string;
}

/** Turns "1,000" / "1.000" into "1000" and "2,5" into "2.5" so different writing styles match. */
function normNumber(raw: string): string {
  let n = raw;
  if (/^\d{1,3}([.,'\u2019 ]\d{3})+$/.test(n)) n = n.replace(/[.,'\u2019 ]/g, "");
  else n = n.replace(",", ".");
  n = n.replace(/^0+(?=\d)/, "");
  return n.includes(".") ? n.replace(/\.?0+$/, "") : n;
}

/** All numbers in a text, normalized. */
export function numbersIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d+(?:[.,'\u2019]\d+)*(?:[.,]\d+)?/g)) out.push(normNumber(m[0]));
  return out;
}

/**
 * Numbers or years the model wrote that do not appear in the sources.
 * Small whole numbers (1-12) are allowed: sources often write them as words ("two banks", "March").
 */
export function unsupportedNumbers(text: string, sourceText: string): string[] {
  const allowed = new Set(numbersIn(sourceText));
  return numbersIn(text).filter((n) => {
    if (allowed.has(n)) return false;
    if (/^\d+$/.test(n) && Number(n) >= 1 && Number(n) <= 12) return false;
    return true;
  });
}

/** Keeps only the sentences whose numbers and dates are all in the sources. */
export function dropUnsupportedSentences(text: string, sourceText: string): string {
  const sentences = text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [text];
  // the regex can split decimals like "2.5": glue back pieces that start with a digit
  const merged: string[] = [];
  for (const piece of sentences) {
    if (merged.length && /^\d/.test(piece)) merged[merged.length - 1] += piece;
    else merged.push(piece);
  }
  return merged.filter((s) => unsupportedNumbers(s, sourceText).length === 0).join("").trim();
}

/**
 * The reliability gate. Every sentence in the brief must point to articles
 * we actually gave the model, belonging to that same story. Anything else is dropped:
 * - items about unknown stories
 * - cited article ids that are not in that story
 * - items left with zero valid citations
 * - stories repeated in more than one place
 * Sources, links and times come from our database, never from the model.
 */
export function validateBrief(
  raw: LlmBrief,
  stories: Map<number, StoryContext>,
  opts: { maxTop: number; maxPerSection: number; allowExtras: boolean },
): { top: BriefItem[]; sections: BriefSection[]; concept: BriefExtra | null; talking_point: BriefExtra | null } {
  const used = new Set<number>();
  const allCitations = new Map<number, Citation>();
  for (const s of stories.values()) for (const c of s.citations) allCitations.set(c.article_id, c);

  const toItem = (it: LlmBriefItem | undefined): BriefItem | null => {
    if (!it || typeof it.story_id !== "number") return null;
    const story = stories.get(it.story_id);
    if (!story || used.has(story.id)) return null;
    const ids = Array.isArray(it.article_ids) ? it.article_ids : [];
    const citations = story.citations.filter((c) => ids.includes(c.article_id));
    if (citations.length === 0) return null;
    const src = story.source_text ?? story.citations.map((c) => c.title).join("\n");
    const check = (t: string) => dropUnsupportedSentences(t, src);
    const what = check(String(it.what ?? "").trim());
    let headline = String(it.headline ?? "").trim();
    if (unsupportedNumbers(headline, src).length) headline = "";
    if (!what || !headline) return null;
    const why = it.why ? check(String(it.why).trim()) : "";
    used.add(story.id);
    return {
      story_id: story.id,
      category: story.category,
      headline: headline.slice(0, 200),
      what: what.slice(0, 700),
      why: why.slice(0, 300) || null,
      citations,
      headline_only: citations.every((c) => c.paywall),
      single_source: story.single_source,
      is_opinion: story.is_opinion,
    };
  };

  const top = (raw.top ?? []).map(toItem).filter((x): x is BriefItem => !!x).slice(0, opts.maxTop);

  const sections: BriefSection[] = [];
  for (const sec of raw.sections ?? []) {
    if (!CATEGORIES.includes(sec?.category as Category)) continue;
    const items = (sec.items ?? []).map(toItem).filter((x): x is BriefItem => !!x).slice(0, opts.maxPerSection);
    if (items.length === 0) continue;
    const existing = sections.find((s) => s.category === sec.category);
    if (existing) existing.items.push(...items);
    else sections.push({ category: sec.category as Category, items });
  }

  const toExtra = (
    e: { title?: string; term?: string; text?: string; explanation?: string; article_ids?: number[] } | null | undefined,
  ): BriefExtra | null => {
    if (!opts.allowExtras || !e) return null;
    const title = String(e.title ?? e.term ?? "").trim();
    const text = String(e.text ?? e.explanation ?? "").trim();
    const citations = (e.article_ids ?? [])
      .map((id) => allCitations.get(id))
      .filter((c): c is Citation => !!c);
    if (!title || !text || citations.length === 0) return null;
    return { title: title.slice(0, 120), text: text.slice(0, 900), citations };
  };

  return {
    top,
    sections,
    concept: toExtra(raw.concept),
    talking_point: toExtra(raw.talking_point),
  };
}
