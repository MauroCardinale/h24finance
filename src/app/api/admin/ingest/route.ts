import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { runIngestion } from "@/lib/pipeline/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** "Raccogli ora" button: runs the ingestion on demand. */
export async function POST() {
  if (!(await currentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await runIngestion()) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String((err as Error)?.message ?? err) }, { status: 500 });
  }
}
