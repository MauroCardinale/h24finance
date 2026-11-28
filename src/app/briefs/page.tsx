import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { fmtDateTime, t } from "@/lib/i18n";
import type { BriefContent } from "@/lib/brief/types";

export const dynamic = "force-dynamic";

export default async function Archive({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const lang = settings.language;

  let query = adminDb()
    .from("briefs")
    .select("id, kind, topic, window_hours, created_at, content")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (q?.trim()) query = query.textSearch("search", q.trim(), { type: "websearch", config: "simple" });
  const { data } = await query;

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{t("archive", lang)}</h1>
      <form className="mt-3">
        <input name="q" defaultValue={q ?? ""} placeholder={t("search", lang)}
          className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-base outline-none focus:border-accent" />
      </form>
      <ul className="mt-4 divide-y divide-line">
        {(data ?? []).map((b) => {
          const c = b.content as BriefContent;
          const label = b.kind === "morning"
            ? t(c.weekend ? "weekendRecap" : "morningBrief", lang)
            : b.topic ? `${t("topicBrief", lang)}: ${b.topic}` : `${t("onDemand", lang)} · ${b.window_hours}h`;
          return (
            <li key={b.id} className="py-3">
              <Link href={`/brief/${b.id}`} className="block hover:text-accent">
                <span className="font-medium">{label}</span>
                <span className="ml-2 text-xs text-muted">{fmtDateTime(b.created_at, lang, settings.timezone)}</span>
                {c.top[0] && <p className="mt-0.5 truncate text-sm text-muted">{c.top[0].headline}</p>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
