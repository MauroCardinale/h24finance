import { adminDb } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { embedTexts } from "@/lib/llm";
import type { NormalizedArticle, SourceConfig } from "@/lib/types";
import { loadSources } from "@/lib/pipeline/sources";
import { fetchSource, mapLimit, type SourceFetchResult } from "@/lib/pipeline/feeds";
import { extractFullText } from "@/lib/pipeline/fulltext";
import { clusterArticles, parseVector, toVectorLiteral } from "@/lib/pipeline/cluster";
import { classifyStories, type StoryForClassification } from "@/lib/pipeline/classify";
import { rankScore } from "@/lib/pipeline/rank";

const CLUSTER_WINDOW_HOURS = 48;
const RANK_WINDOW_HOURS = 72;
const MAX_CLASSIFY_PER_RUN = 60;

export interface IngestReport {
  newArticles: number;
  newStories: number;
  classified: number;
  failedSources: string[];
  sourceStatus: { id: string; status: string; items: number; error: string | null }[];
}

export async function syncSources(sources: SourceConfig[]) {
  const db = adminDb();
  const rows = sources.map((s) => ({
    id: s.id,
    name: s.name,
    feed_url: s.feed_url,
    fallback_query: s.fallback,
    category: s.category,
    tier: s.tier,
    language: s.language,
    paywall: s.paywall,
    full_text: s.full_text,
    enabled: s.enabled,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await db.from("sources").upsert(rows, { onConflict: "id" });
  if (error) throw new Error(`sources upsert: ${error.message}`);
}

export async function saveSourceStatus(results: SourceFetchResult[]) {
  const db = adminDb();
  const now = new Date().toISOString();
  await mapLimit(results, 8, async (r) => {
    await db
      .from("sources")
      .update({
        status: r.status,
        last_error: r.error,
        last_item_count: r.itemCount,
        ...(r.status !== "dead" ? { last_ok_at: now } : {}),
      })
      .eq("id", r.source.id);
  });
}

/** Fetches every enabled source and records which feeds work. */
export async function checkFeeds(): Promise<SourceFetchResult[]> {
  const sources = loadSources();
  await syncSources(sources);
  const results = await mapLimit(sources.filter((s) => s.enabled), 6, (s) => fetchSource(s));
  await saveSourceStatus(results);
  return results;
}

async function existingHashes(hashes: string[]): Promise<Set<string>> {
  const db = adminDb();
  const found = new Set<string>();
  for (let i = 0; i < hashes.length; i += 200) {
    const { data, error } = await db.from("articles").select("url_hash").in("url_hash", hashes.slice(i, i + 200));
    if (error) throw new Error(`dedupe lookup: ${error.message}`);
    data?.forEach((r) => found.add(r.url_hash));
  }
  return found;
}

function embeddingText(a: NormalizedArticle & { full_text?: string | null }): string {
  return [a.title, a.abstract ?? "", (a.full_text ?? "").slice(0, 600)].join("\n").slice(0, 2000);
}

export interface IngestOptions {
  /** Max new articles to embed (default MAX_ARTICLES_PER_RUN). 90 or less = no 1-minute embedding pause. */
  maxArticles?: number;
  /** Max stories to classify (default 60). */
  maxClassify?: number;
}

export async function runIngestion(now = new Date(), opts: IngestOptions = {}): Promise<IngestReport> {
  const db = adminDb();
  const { data: run } = await db.from("ingestion_runs").insert({}).select("id").single();

  try {
    // 1. Sources
    const sources = loadSources();
    await syncSources(sources);
    const byId = new Map(sources.map((s) => [s.id, s]));

    // 2. Fetch feeds
    const results = await mapLimit(sources.filter((s) => s.enabled), 6, (s) => fetchSource(s, now));
    await saveSourceStatus(results);
    const failedSources = results.filter((r) => r.status === "dead").map((r) => r.source.id);

    // 3. Dedupe (within the batch, then against the DB)
    const batch = new Map<string, NormalizedArticle>();
    for (const r of results) for (const a of r.articles) if (!batch.has(a.url_hash)) batch.set(a.url_hash, a);
    const known = await existingHashes([...batch.keys()]);
    // Newest first, best tier first on ties; the backlog is picked up by the next runs.
    const fresh: (NormalizedArticle & { full_text?: string | null })[] = [...batch.values()]
      .filter((a) => !known.has(a.url_hash))
      .sort((x, y) =>
        y.published_at.localeCompare(x.published_at) ||
        (byId.get(x.source_id)?.tier ?? 3) - (byId.get(y.source_id)?.tier ?? 3))
      .slice(0, opts.maxArticles ?? env.maxArticlesPerRun());

    // 4. Full text, only for free sources that allow it
    const fullTextTargets = fresh.filter((a) => byId.get(a.source_id)?.full_text).slice(0, env.maxFullTextPerRun());
    await mapLimit(fullTextTargets, 5, async (a) => {
      a.full_text = await extractFullText(a.url);
    });

    let newStoriesCount = 0;
    if (fresh.length > 0) {
      // 5. Embeddings
      const vectors = await embedTexts(fresh.map(embeddingText), "CLUSTERING");

      // 6. Cluster against recent stories
      const since = new Date(now.getTime() - CLUSTER_WINDOW_HOURS * 3600_000).toISOString();
      const { data: recent, error: recentErr } = await db
        .from("stories")
        .select("id, centroid, source_count")
        .gte("last_seen_at", since);
      if (recentErr) throw new Error(`recent stories: ${recentErr.message}`);
      const candidates = (recent ?? [])
        .map((s) => ({ storyId: s.id as number, centroid: parseVector(s.centroid), size: s.source_count as number }))
        .filter((s): s is { storyId: number; centroid: number[]; size: number } => !!s.centroid);

      // Oldest first, so the first article of a story is the earliest report.
      const order = fresh.map((a, i) => ({ a, v: vectors[i] }))
        .sort((x, y) => x.a.published_at.localeCompare(y.a.published_at));
      const clusters = clusterArticles(
        candidates,
        order.map(({ a, v }) => ({ key: a.url_hash, embedding: v })),
        env.clusterThreshold(),
      );

      // 7. Create new stories
      const vecByHash = new Map(order.map(({ a, v }) => [a.url_hash, v]));
      const artByHash = new Map(order.map(({ a }) => [a.url_hash, a]));
      const newStoryIds: number[] = [];
      for (let i = 0; i < clusters.newClusters.length; i += 100) {
        const chunk = clusters.newClusters.slice(i, i + 100);
        const { data, error } = await db
          .from("stories")
          .insert(
            chunk.map((c) => {
              const first = artByHash.get(c.keys[0])!;
              return {
                title: first.title,
                centroid: toVectorLiteral(c.centroid),
                first_seen_at: first.published_at,
                last_seen_at: first.published_at,
                is_opinion: first.is_opinion,
              };
            }),
          )
          .select("id");
        if (error) throw new Error(`insert stories: ${error.message}`);
        newStoryIds.push(...(data ?? []).map((d) => d.id as number));
      }
      newStoriesCount = newStoryIds.length;

      // 8. Insert articles with their story
      const articleRows = order.map(({ a }) => {
        const asg = clusters.assignments.get(a.url_hash)!;
        const storyId = asg.kind === "existing" ? asg.storyId : newStoryIds[asg.clusterIndex];
        return {
          ...a,
          full_text: a.full_text ?? null,
          embedding: toVectorLiteral(vecByHash.get(a.url_hash)!),
          story_id: storyId,
        };
      });
      for (let i = 0; i < articleRows.length; i += 100) {
        const { error } = await db
          .from("articles")
          .upsert(articleRows.slice(i, i + 100), { onConflict: "url_hash", ignoreDuplicates: true });
        if (error) throw new Error(`insert articles: ${error.message}`);
      }

      // 9. Refresh counters of touched stories
      const touched = new Set<number>([...newStoryIds, ...clusters.updatedStories.keys()]);
      await refreshStoryStats([...touched], byId);
      await mapLimit([...clusters.updatedStories.entries()], 8, async ([id, u]) => {
        await db.from("stories").update({ centroid: toVectorLiteral(u.centroid) }).eq("id", id);
      });
    }

    // 10. Classify stories that need it
    const classified = await classifyPending(byId, opts.maxClassify ?? MAX_CLASSIFY_PER_RUN);

    // 11. Re-rank recent stories
    await rerankRecent(now);

    const report: IngestReport = {
      newArticles: fresh.length,
      newStories: newStoriesCount,
      classified,
      failedSources,
      sourceStatus: results.map((r) => ({ id: r.source.id, status: r.status, items: r.itemCount, error: r.error })),
    };
    if (run) {
      await db.from("ingestion_runs").update({
        finished_at: new Date().toISOString(),
        new_articles: report.newArticles,
        new_stories: report.newStories,
        classified: report.classified,
        failed_sources: failedSources,
      }).eq("id", run.id);
    }
    return report;
  } catch (err) {
    if (run) {
      await db.from("ingestion_runs").update({
        finished_at: new Date().toISOString(),
        error: String((err as Error)?.message ?? err).slice(0, 1000),
      }).eq("id", run.id);
    }
    throw err;
  }
}

async function refreshStoryStats(storyIds: number[], sources: Map<string, SourceConfig>) {
  const db = adminDb();
  for (let i = 0; i < storyIds.length; i += 100) {
    const ids = storyIds.slice(i, i + 100);
    const { data, error } = await db
      .from("articles")
      .select("story_id, source_id, published_at")
      .in("story_id", ids);
    if (error) throw new Error(`story stats: ${error.message}`);
    const stats = new Map<number, { sources: Set<string>; last: string }>();
    for (const a of data ?? []) {
      const s = stats.get(a.story_id) ?? { sources: new Set<string>(), last: a.published_at };
      s.sources.add(a.source_id);
      if (a.published_at > s.last) s.last = a.published_at;
      stats.set(a.story_id, s);
    }
    await mapLimit([...stats.entries()], 8, async ([id, s]) => {
      const tiers = [...s.sources].map((sid) => sources.get(sid)?.tier ?? 3);
      await db.from("stories").update({
        source_count: s.sources.size,
        best_tier: Math.min(...tiers),
        last_seen_at: s.last,
      }).eq("id", id);
    });
  }
}

async function classifyPending(sources: Map<string, SourceConfig>, max: number): Promise<number> {
  const db = adminDb();
  const { data: pending } = await db
    .from("stories")
    .select("id")
    .eq("needs_classification", true)
    .order("last_seen_at", { ascending: false })
    .limit(max);
  const ids = (pending ?? []).map((p) => p.id as number);
  if (ids.length === 0) return 0;

  const { data: arts } = await db
    .from("articles")
    .select("story_id, source_id, title, abstract")
    .in("story_id", ids);
  const grouped = new Map<number, StoryForClassification>();
  for (const id of ids) grouped.set(id, { id, articles: [] });
  for (const a of arts ?? []) {
    grouped.get(a.story_id)?.articles.push({
      source: sources.get(a.source_id)?.name ?? a.source_id,
      title: a.title,
      abstract: a.abstract,
    });
  }

  let done = 0;
  const all = [...grouped.values()].filter((s) => s.articles.length > 0);
  for (let i = 0; i < all.length; i += 20) {
    const chunk = all.slice(i, i + 20);
    let results;
    try {
      results = await classifyStories(chunk);
    } catch {
      break; // rate limit or outage: the rest is retried next run
    }
    for (const c of results) {
      await db.from("stories").update({
        category: c.category,
        title_en: c.title_en || null,
        title_it: c.title_it || null,
        is_opinion: c.is_opinion,
        impact: c.impact,
        impact_reasons: c.impact_reasons,
        needs_classification: false,
        classified_at: new Date().toISOString(),
      }).eq("id", c.id);
      const tags = [
        ...c.companies.map((v) => ({ kind: "company", value: v })),
        ...c.countries.map((v) => ({ kind: "country", value: v })),
        ...c.sectors.map((v) => ({ kind: "sector", value: v })),
        ...c.topics.map((v) => ({ kind: "topic", value: v })),
      ].map((t) => ({ story_id: c.id, ...t }));
      if (tags.length) await db.from("story_tags").upsert(tags, { ignoreDuplicates: true });
      done++;
    }
  }
  return done;
}

export async function rerankRecent(now = new Date()) {
  const db = adminDb();
  const since = new Date(now.getTime() - RANK_WINDOW_HOURS * 3600_000).toISOString();
  const { data: stories } = await db
    .from("stories")
    .select("id, title, title_en, source_count, best_tier, impact, is_opinion, last_seen_at")
    .gte("last_seen_at", since)
    .limit(2000);
  if (!stories?.length) return;
  const ids = stories.map((s) => s.id as number);
  const tagsByStory = new Map<number, string[]>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data: tags } = await db.from("story_tags").select("story_id, value").in("story_id", ids.slice(i, i + 300));
    for (const t of tags ?? []) {
      const list = tagsByStory.get(t.story_id) ?? [];
      list.push(t.value);
      tagsByStory.set(t.story_id, list);
    }
  }
  await mapLimit(stories, 10, async (s) => {
    const score = rankScore(
      {
        source_count: s.source_count,
        best_tier: s.best_tier,
        impact: s.impact,
        is_opinion: s.is_opinion,
        last_seen_at: s.last_seen_at,
        title: s.title_en ?? s.title,
        tags: tagsByStory.get(s.id) ?? [],
      },
      now,
    );
    await db.from("stories").update({ rank_score: score }).eq("id", s.id);
  });
}
