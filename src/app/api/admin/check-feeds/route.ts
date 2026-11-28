import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { checkFeeds } from "@/lib/pipeline/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST() {
  if (!(await currentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const results = await checkFeeds();
    return NextResponse.json({
      ok: true,
      results: results.map((r) => ({ id: r.source.id, status: r.status, items: r.itemCount, error: r.error })),
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String((err as Error)?.message ?? err) }, { status: 500 });
  }
}
