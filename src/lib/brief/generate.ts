import { adminDb } from "@/lib/supabase/admin";
import { activeModel, embedTexts, generateJson } from "@/lib/llm";
import { cosine, parseVector } from "@/lib/pipeline/cluster";
import { CATEGORIES, CATEGORY_LABELS, type Category, type Language } from "@/lib/types";
import type { BriefContent, BriefKind, Citation, LlmBrief } from "@/lib/brief/types";
import { validateBrief, type StoryContext } from "@/lib/brief/validate";
import { buildBriefPrompt, briefSchema, briefSystem } from "@/lib/brief/prompt";

export interface BriefOptions {
  kind: BriefKind;
  userId: string;
  language: Language;
  windowHours: number;
  categories?: Category[];
  topic?: string | null;
  now?: Date;
  localDate?: string; // morning briefs: the user's local date
  weekend?: boolean;
}

const MAX_ARTICLES_PER_STORY = 3;

interface StoryRowLite {
  id: number;
  title: string;
  title_en: string | null;
  title_it: string | null;
  category: Category | null;
  is_opinion: boolean;
  single_source: boolean;
  source_count: number;
  rank_score: number;
  impact: number;
  impact_reasons: string[];
  centroid?: unknown;
}

async function selectStories(opts: BriefOptions): Promise<StoryRowLite[]> {
  const db = adminDb();
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - opts.windowHours * 3600_000).toISOString();
  const limit = opts.kind === "morning" ? 25 : 15;

  let q = db
    .from("stories")
    .select("id, title, title_en, title_it, category, is_opinion, single_source, source_count, rank_score, impact, impact_reasons" +
      (opts.topic ? ", centroid" : ""))
    .gte("last_seen_at", since)
    .order("rank_score", { ascending: false });
  if (opts.categories?.length) q = q.in("category", opts.categories);
  const { data, error } = await q.limit(opts.topic ? 400 : limit);
  if (error) throw new Error(`select stories: ${error.message}`);
  const rows = (data ?? []) as unknown as StoryRowLite[];

  if (!opts.topic) return rows;

  // Topic brief: semantic similarity + keyword match on titles and tags.
  const topic = opts.topic.toLowerCase();
  const [qv] = await embedTexts([opts.topic], "RETRIEVAL_QUERY");
  const ids = rows.map((r) => r.id);
  const { data: tags } = ids.length
    ? await db.from("story_tags").select("story_id, value").in("story_id", ids.slice(0, 400))
    : { data: [] as { story_id: number; value: string }[] };
  const tagText = new Map<number, string>();
  for (const t of tags ?? []) tagText.set(t.story_id, `${tagText.get(t.story_id) ?? ""} ${t.value}`.toLowerCase());

  const words = topic.split(/\s+/).filter((w) => w.length >= 3);
  return rows
    .map((r) => {
      const v = parseVector(r.centroid);
      const sim = v ? cosine(qv, v) : 0;
      const hay = `${r.title} ${r.title_en ?? ""} ${r.title_it ?? ""} ${tagText.get(r.id) ?? ""}`.toLowerCase();
      const kw = words.length > 0 && words.every((w) => hay.includes(w)) ? 0.15 : 0;
      return { r, score: sim + kw };
    })
    .filter((x) => x.score >= 0.62)
    .sort((a, b) => b.score - a.score || b.r.rank_score - a.r.rank_score)
    .slice(0, 15)
    .map((x) => x.r);
}

async function loadCitations(storyIds: number[]) {
  const db = adminDb();
  const [{ data: arts, error }, { data: sources }] = await Promise.all([
    db.from("articles")
      .select("id, story_id, source_id, url, title, abstract, full_text, published_at, is_opinion")
      .in("story_id", storyIds)
      .order("published_at", { ascending: false }),
    db.from("sources").select("id, name, tier, paywall"),
  ]);
  if (error) throw new Error(`load articles: ${error.message}`);
  const srcMap = new Map((sources ?? []).map((s) => [s.id as string, s]));

  const byStory = new Map<number, { citation: Citation; text: string; opinion: boolean }[]>();
  for (const a of arts ?? []) {
    const list = byStory.get(a.story_id) ?? [];
    // one article per source per story, best tiers first
    if (list.some((x) => x.citation.source_id === a.source_id)) continue;
    const s = srcMap.get(a.source_id);
    const paywall = Boolean(s?.paywall);
    list.push({
      citation: {
        article_id: a.id,
        source_id: a.source_id,
        source_name: s?.name ?? a.source_id,
        url: a.url,
        title: a.title,
        published_at: a.published_at,
        paywall,
        tier: s?.tier ?? 3,
      },
      // Paywalled sources: only title + feed abstract, never full text.
      text: paywall ? a.abstract ?? "" : (a.full_text ?? a.abstract ?? "").slice(0, 700),
      opinion: a.is_opinion,
    });
    byStory.set(a.story_id, list);
  }
  for (const [id, list] of byStory) {
    list.sort((x, y) => x.citation.tier - y.citation.tier);
    byStory.set(id, list.slice(0, MAX_ARTICLES_PER_STORY));
  }
  return byStory;
}

function plainText(c: BriefContent): string {
  const parts: string[] = [];
  const items = [...c.top, ...c.sections.flatMap((s) => s.items)];
  for (const i of items) parts.push(i.headline, i.what, i.why ?? "", i.citations.map((x) => x.source_name).join(" "));
  if (c.concept) parts.push(c.concept.title, c.concept.text);
  if (c.talking_point) parts.push(c.talking_point.title, c.talking_point.text);
  if (c.topic) parts.push(c.topic);
  return parts.join("\n");
}

export async function generateBrief(opts: BriefOptions): Promise<{ id: number; content: BriefContent }> {
  const now = opts.now ?? new Date();
  const stories = await selectStories(opts);
  const citations = stories.length ? await loadCitations(stories.map((s) => s.id)) : new Map();

  const contexts = new Map<number, StoryContext>();
  const promptStories: { story: StoryRowLite; articles: { citation: Citation; text: string; opinion: boolean }[] }[] = [];
  for (const s of stories) {
    const arts = citations.get(s.id) ?? [];
    if (arts.length === 0) continue;
    contexts.set(s.id, {
      id: s.id,
      category: s.category,
      single_source: s.source_count <= 1,
      is_opinion: s.is_opinion || arts.every((a: { opinion: boolean }) => a.opinion),
      citations: arts.map((a: { citation: Citation }) => a.citation),
      source_text: arts.map((a: { citation: Citation; text: string }) => `${a.citation.title}\n${a.text}`).join("\n"),
    });
    promptStories.push({ story: s, articles: arts });
  }
  // Prefer stories we can read in full: +20% to stories with at least one free (non-paywall) source.
  const readable = (p: { story: StoryRowLite; articles: { citation: Citation }[] }) =>
    p.story.rank_score * (p.articles.some((a: { citation: Citation }) => !a.citation.paywall) ? 1.2 : 1);
  promptStories.sort((a, b) => readable(b) - readable(a));

  const base: BriefContent = {
    version: 1,
    kind: opts.kind,
    language: opts.language,
    window_hours: opts.windowHours,
    generated_at: now.toISOString(),
    topic: opts.topic ?? null,
    categories: opts.categories ?? [],
    weekend: Boolean(opts.weekend),
    top: [],
    sections: [],
    concept: null,
    talking_point: null,
    stats: {
      stories_considered: promptStories.length,
      articles_considered: promptStories.reduce((n, p) => n + p.articles.length, 0),
    },
    empty_reason: null,
  };

  let content = base;
  if (promptStories.length === 0) {
    content = { ...base, empty_reason: "no_stories" };
  } else {
    const isMorning = opts.kind === "morning";
    const raw = await generateJson<LlmBrief>({
      model: "smart",
      purpose: `brief_${opts.kind}`,
      system: briefSystem(opts.language),
      prompt: buildBriefPrompt({
        kind: opts.kind,
        language: opts.language,
        windowHours: opts.windowHours,
        topic: opts.topic ?? null,
        weekend: Boolean(opts.weekend),
        categories: opts.categories ?? [],
        stories: promptStories,
        now,
      }),
      schema: briefSchema(isMorning),
      temperature: 0.3,
    });
    const v = validateBrief(raw, contexts, {
      maxTop: isMorning ? 5 : 8,
      maxPerSection: isMorning ? 5 : 4,
      allowExtras: isMorning,
    });
    // Keep sections in our canonical order.
    v.sections.sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
    content = { ...base, ...v };
    if (content.top.length === 0 && content.sections.length === 0) content.empty_reason = "validation_failed";
  }

  const db = adminDb();
  const row = {
    user_id: opts.userId,
    kind: opts.kind,
    window_hours: opts.windowHours,
    topic: opts.topic ?? null,
    categories: opts.categories ?? [],
    language: opts.language,
    content,
    plain_text: plainText(content),
    story_ids: [...content.top, ...content.sections.flatMap((s) => s.items)].map((i) => i.story_id),
    model: await activeModel("smart"),
    local_date: opts.localDate ?? null,
  };
  const { data, error } = await db.from("briefs").insert(row).select("id").single();
  if (error) throw new Error(`save brief: ${error.message}`);
  return { id: data.id as number, content };
}

export function categoryLabel(c: Category, lang: Language) {
  return CATEGORY_LABELS[c][lang];
}
