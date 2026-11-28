import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/http/cron-auth";
import { adminDb } from "@/lib/supabase/admin";
import { morningPlan } from "@/lib/schedule";
import { generateBrief } from "@/lib/brief/generate";
import type { UserSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = adminDb();
  const now = new Date();
  const { data: users, error } = await db.from("settings").select("*");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const results: { user: string; status: string }[] = [];
  for (const s of (users ?? []) as UserSettings[]) {
    const plan = morningPlan(now, s.timezone, s.brief_time);
    if (!plan.due) {
      results.push({ user: s.user_id, status: "not_yet" });
      continue;
    }
    const { data: existing } = await db
      .from("briefs")
      .select("id")
      .eq("user_id", s.user_id)
      .eq("kind", "morning")
      .eq("local_date", plan.localDate)
      .maybeSingle();
    if (existing) {
      results.push({ user: s.user_id, status: "already_done" });
      continue;
    }
    try {
      const { id } = await generateBrief({
        kind: "morning",
        userId: s.user_id,
        language: s.language,
        windowHours: plan.windowHours,
        weekend: plan.weekend,
        localDate: plan.localDate,
        now,
      });
      results.push({ user: s.user_id, status: `created ${id}` });
      // Phase 3: push notification + email go here.
    } catch (err) {
      results.push({ user: s.user_id, status: `error: ${String((err as Error)?.message ?? err)}` });
    }
  }
  return NextResponse.json({ ok: true, results });
}

export const GET = handle;
export const POST = handle;
