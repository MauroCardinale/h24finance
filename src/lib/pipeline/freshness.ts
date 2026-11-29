import { adminDb } from "@/lib/supabase/admin";

/** Minutes since the last collection run started (null if there has never been one). */
export async function minutesSinceLastIngest(now = new Date()): Promise<number | null> {
  const { data } = await adminDb()
    .from("ingestion_runs")
    .select("started_at")
    .order("started_at", { ascending: false })
    .limit(1);
  const last = data?.[0]?.started_at as string | undefined;
  return last ? (now.getTime() - new Date(last).getTime()) / 60_000 : null;
}

/** On-demand briefs collect fresh news first when the last collection is older than this. */
export const REFRESH_AFTER_MINUTES = 30;

/** Light collection used before an on-demand brief: one embedding batch, so no 1-minute pause. */
export const QUICK_INGEST = { maxArticles: 80, maxClassify: 40 } as const;
