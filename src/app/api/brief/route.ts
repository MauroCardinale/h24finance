import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { generateBrief } from "@/lib/brief/generate";
import { parseBriefRequest, snapWindow } from "@/lib/brief/parse-request";
import { CATEGORIES } from "@/lib/types";
import { runIngestion } from "@/lib/pipeline/ingest";
import { minutesSinceLastIngest, QUICK_INGEST, REFRESH_AFTER_MINUTES } from "@/lib/pipeline/freshness";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bodySchema = z.object({
  windowHours: z.number().int().min(1).max(168).optional(),
  categories: z.array(z.enum(CATEGORIES)).optional(),
  language: z.enum(["en", "it"]).optional(),
  text: z.string().max(300).optional(),
});

const CACHE_MINUTES = 30;

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const body = parsed.data;

  let windowHours = snapWindow(body.windowHours ?? 24);
  let topic: string | null = null;
  if (body.text?.trim()) {
    const r = parseBriefRequest(body.text, windowHours);
    windowHours = r.windowHours;
    topic = r.topic ?? (/\b(ore|hours?|h)\b|\bsuccesso\b|\bhappened\b/i.test(body.text) ? null : body.text.trim());
  }
  const categories = body.categories ?? [];
  const language = body.language ?? "en";
  const kind = topic ? "topic" : "on_demand";

  // Same request in the last 30 minutes? Reuse it instead of calling the AI again.
  const db = adminDb();
  const since = new Date(Date.now() - CACHE_MINUTES * 60_000).toISOString();
  let q = db.from("briefs").select("id")
    .eq("user_id", user.id).eq("kind", kind).eq("window_hours", windowHours).eq("language", language)
    .gte("created_at", since).order("created_at", { ascending: false }).limit(1);
  q = topic ? q.ilike("topic", topic) : q.is("topic", null);
  const { data: cached } = await q;
  const hit = (cached ?? []).find(Boolean);
  if (hit && categories.length === 0) return NextResponse.json({ id: hit.id, cached: true });

  // News older than 30 minutes? Collect the latest first (light run, ~30-60 s).
  // If collecting fails we still write the brief from what we have.
  let refreshed = false;
  try {
    const age = await minutesSinceLastIngest();
    if (age === null || age > REFRESH_AFTER_MINUTES) {
      // Wait at most 90 s for the collection, so the brief still fits in Vercel's 5-minute limit.
      refreshed = await Promise.race([
        runIngestion(new Date(), QUICK_INGEST).then(() => true),
        new Promise<boolean>((r) => setTimeout(() => r(false), 90_000)),
      ]);
    }
  } catch {
    refreshed = false;
  }

  try {
    const { id } = await generateBrief({ kind, userId: user.id, language, windowHours, categories, topic });
    return NextResponse.json({ id, cached: false, refreshed });
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    const rateLimited = /429|RESOURCE_EXHAUSTED/i.test(msg);
    return NextResponse.json(
      { error: rateLimited ? "rate_limited" : "generation_failed", detail: msg.slice(0, 300) },
      { status: rateLimited ? 429 : 500 },
    );
  }
}
