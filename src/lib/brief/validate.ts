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
    const what = String(it.what ?? "").trim();
    const headline = String(it.headline ?? "").trim();
    if (!what || !headline) return null;
    const ids = Array.isArray(it.article_ids) ? it.article_ids : [];
    const citations = story.citations.filter((c) => ids.includes(c.article_id));
    if (citations.length === 0) return null;
    used.add(story.id);
    return {
      story_id: story.id,
      category: story.category,
      headline: headline.slice(0, 200),
      what: what.slice(0, 700),
      why: it.why ? String(it.why).trim().slice(0, 300) || null : null,
      citations,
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
