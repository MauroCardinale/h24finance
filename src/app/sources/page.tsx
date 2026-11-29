import { requireUser } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { fmtDateTime } from "@/lib/i18n";
import { AdminActions } from "@/components/AdminActions";

export const dynamic = "force-dynamic";

const STATUS_STYLE: Record<string, string> = {
  ok: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
  fallback: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  dead: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200",
  unknown: "bg-surface text-muted",
};

export default async function SourcesPage() {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const db = adminDb();
  const [{ data: sources }, { data: runs }, { data: usage }] = await Promise.all([
    db.from("sources").select("*").order("category").order("tier"),
    db.from("ingestion_runs").select("*").order("started_at", { ascending: false }).limit(5),
    db.from("llm_usage").select("ok, purpose, model, error, at").gte("at", new Date(Date.now() - 86400_000).toISOString()).order("at", { ascending: false }),
  ]);
  const calls = usage?.length ?? 0;
  const failures = usage?.filter((u) => !u.ok).length ?? 0;

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Sources</h1>
      <p className="mt-1 text-sm text-muted">
        Edit the list in <code>sources.yaml</code>. <b>ok</b> = official feed works · <b>fallback</b> = using Google
        News for that site · <b>dead</b> = nothing works.
      </p>
      <AdminActions />

      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wider text-muted">
          <tr><th className="py-2">Source</th><th>Tier</th><th>Status</th><th className="text-right">Items</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {(sources ?? []).map((s) => (
            <tr key={s.id} className="align-top">
              <td className="py-2">
                <div className="font-medium">{s.name}{s.paywall && <span className="ml-1 text-xs text-muted">· paywall</span>}</div>
                {s.last_error && s.status !== "ok" && <div className="text-xs text-muted">{s.last_error}</div>}
              </td>
              <td className="py-2">{s.tier}</td>
              <td className="py-2">
                <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_STYLE[s.status] ?? ""}`}>{s.status}</span>
              </td>
              <td className="py-2 text-right tabular-nums">{s.last_item_count ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mt-8 text-xs font-semibold uppercase tracking-wider text-muted">Last collection runs</h2>
      <ul className="mt-2 space-y-1 text-sm">
        {(runs ?? []).map((r) => (
          <li key={r.id}>
            {fmtDateTime(r.started_at, settings.language, settings.timezone)} · {r.new_articles} articles ·{" "}
            {r.new_stories} stories · {r.classified} classified
            {r.error && (
              <span className="text-red-600 dark:text-red-400">
                {" "}· error: {/429|RESOURCE_EXHAUSTED/.test(r.error) ? "Gemini free-tier rate limit (retried next run)" : r.error.slice(0, 200)}
              </span>
            )}
            {!r.finished_at && !r.error && <span className="text-muted"> · running…</span>}
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-xs font-semibold uppercase tracking-wider text-muted">AI usage, last 24h</h2>
      <p className="mt-1 text-sm">{calls} calls{failures ? `, ${failures} failed (often free-tier rate limits; retried next run)` : ""}.</p>
      {failures > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-muted">
          {usage!.filter((u) => !u.ok).slice(0, 8).map((u, i) => (
            <li key={i} className="break-words">
              {new Date(u.at as string).toLocaleString("it-IT", { timeZone: settings.timezone })} · {u.purpose} · {u.model}:{" "}
              {String(u.error ?? "").slice(0, 300)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
