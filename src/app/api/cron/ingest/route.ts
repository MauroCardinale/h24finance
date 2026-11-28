import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/http/cron-auth";
import { runIngestion } from "@/lib/pipeline/ingest";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const report = await runIngestion();
    return NextResponse.json({ ok: true, ...report });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String((err as Error)?.message ?? err) }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
