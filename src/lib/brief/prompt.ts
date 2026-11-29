import { CATEGORIES, CATEGORY_LABELS, type Category, type Language } from "@/lib/types";
import type { BriefKind, Citation } from "@/lib/brief/types";

export function briefSystem(lang: Language): string {
  const language = lang === "it" ? "Italian" : "English";
  return `You are the editor of h24finance, a daily briefing for a master's student in corporate finance
and investment banking who targets IB, M&A, PE/VC and startups. He knows the basics; he wants to know WHY things matter.

NON-NEGOTIABLE RULES
1. Use ONLY the facts in the articles provided. Never add facts, numbers, names or dates from your own knowledge.
   Do not add a year, quarter or date that the article does not state (write "Q1", not "Q1 2026", if the year is not given).
   Every number you write must appear in the cited articles: sentences with other numbers are deleted automatically.
2. Every item must cite the article ids (A-numbers) it is based on, and only articles of that same story.
3. Rephrase in your own words. Never copy more than 8 consecutive words from an article.
4. Separate facts from forecasts and opinions: write "expected", "forecast", "according to X" when the source does;
   if a story is an opinion piece, say whose opinion it is.
5. If articles disagree on a fact, say so briefly ("X reports …, Y reports …").
6. The "why it matters" line may give context and implications, but must not state new facts or numbers.
7. Write in ${language}. Be concise and concrete. No hype, no emojis.${lang === "it" ? "\n   Use correct Italian spelling with accents (è, é, à, ò, ù, ì): never write \"e\" for \"è\" or \"unita\" for \"unità\"." : ""}`;
}

const itemSchema = (withWhy: boolean) => ({
  type: "object",
  properties: {
    story_id: { type: "integer" },
    headline: { type: "string", description: "Short headline, max 12 words" },
    what: { type: "string", description: "What happened, 2-3 short sentences" },
    ...(withWhy ? { why: { type: "string", description: "Why it matters, 1 sentence" } } : {}),
    article_ids: { type: "array", items: { type: "integer" }, description: "A-numbers cited" },
  },
  required: ["story_id", "headline", "what", ...(withWhy ? ["why"] : []), "article_ids"],
});

export function briefSchema(morning: boolean): Record<string, unknown> {
  const extra = (titleKey: string, textKey: string, desc: string) => ({
    type: "object",
    properties: {
      [titleKey]: { type: "string" },
      [textKey]: { type: "string", description: desc },
      article_ids: { type: "array", items: { type: "integer" } },
    },
    required: [titleKey, textKey, "article_ids"],
  });
  return {
    type: "object",
    properties: {
      top: { type: "array", items: itemSchema(true) },
      sections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            category: { type: "string", enum: [...CATEGORIES] },
            items: { type: "array", items: itemSchema(true) },
          },
          required: ["category", "items"],
        },
      },
      ...(morning
        ? {
            concept: extra("term", "explanation", "A finance term from today's news explained in max 3 lines"),
            talking_point: extra("title", "text", "A 30-second interview talking point (~80 words) based on one story"),
          }
        : {}),
    },
    required: ["top", "sections", ...(morning ? ["concept", "talking_point"] : [])],
  };
}

interface PromptStory {
  story: {
    id: number;
    title: string;
    category: Category | null;
    source_count: number;
    impact: number;
    impact_reasons: string[];
    is_opinion: boolean;
  };
  articles: { citation: Citation; text: string; opinion: boolean }[];
}

function fmtTime(iso: string): string {
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

export function buildBriefPrompt(p: {
  kind: BriefKind;
  language: Language;
  windowHours: number;
  topic: string | null;
  weekend: boolean;
  categories: Category[];
  stories: PromptStory[];
  now: Date;
}): string {
  const header: string[] = [`Now: ${fmtTime(p.now.toISOString())}. Window: last ${p.windowHours} hours.`];

  if (p.kind === "morning" && !p.weekend) {
    header.push(`Write the MORNING BRIEF (5-7 minute read):
- "top": the 3-5 stories that matter most today (prefer high impact, many sources, tier 1).
- "sections": up to 4 items each for macro_central_banks, deals_ib, startup_vc (focus on Europe and Italy for startups).
  You may add other categories only if important. Do not repeat a story already in "top".
- "concept": one finance term that appears in today's stories, explained in max 3 lines for a finance student.
- "talking_point": turn one story into a 30-second spoken point for a finance interview: the fact, why it matters,
  and a smart angle (implication for deals, valuations, rates or the sector).`);
  } else if (p.kind === "morning" && p.weekend) {
    header.push(`Write a light WEEKEND RECAP: markets are closed.
- "top": the 3-5 most important stories of the period.
- "sections": up to 3 items each for macro_central_banks, deals_ib, startup_vc. No repeats.
- "concept" and "talking_point" as usual.`);
  } else if (p.kind === "topic") {
    header.push(`Write a COMPACT TOPIC BRIEF about: "${p.topic}".
- "top": up to 6 stories relevant to the topic, most important first. Skip stories that are not really about it.
- "sections": leave empty.`);
  } else {
    header.push(`Write a COMPACT UPDATE of what happened in the window.
- "top": up to 6 most important stories.
- "sections": up to 3 items for other notable categories${p.categories.length ? ` (only: ${p.categories.join(", ")})` : ""}. No repeats.`);
  }

  const body = p.stories.map(({ story, articles }) => {
    const cat = story.category ? CATEGORY_LABELS[story.category].en : "unclassified";
    const flags = [
      `category: ${cat}`,
      `sources: ${story.source_count}`,
      `impact: ${story.impact}/3${story.impact_reasons.length ? ` (${story.impact_reasons.join(", ")})` : ""}`,
      story.is_opinion ? "OPINION" : null,
      articles.every((a) => a.citation.paywall) ? "headline+abstract only" : "full text available",
    ].filter(Boolean).join(" | ");
    const arts = articles.map(({ citation: c, text, opinion }) => {
      const tags = [`tier ${c.tier}`, fmtTime(c.published_at), c.paywall ? "paywall: headline+abstract only" : null,
        opinion ? "OPINION" : null].filter(Boolean).join(", ");
      return `  [A${c.article_id}] ${c.source_name} (${tags})\n  Title: ${c.title}${text ? `\n  Text: ${text}` : ""}`;
    });
    return `### Story ${story.id} — ${flags}\n${arts.join("\n")}`;
  });

  return `${header.join("\n")}

In "article_ids" use the numbers only (e.g. A123 → 123). "story_id" is the Story number.

STORIES (ranked by importance)
${body.join("\n\n")}`;
}
