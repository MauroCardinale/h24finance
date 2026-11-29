export const dynamic = "force-dynamic";

const VARS: { name: string; hint: string; check?: (v: string) => string | null }[] = [
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    hint: "Supabase → Project Settings → Data API → Project URL (only https://xxxx.supabase.co, nothing after .co)",
    check: (v) => (/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(v) ? null : "should be exactly https://xxxx.supabase.co"),
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    hint: "Supabase → Project Settings → API → anon / publishable key",
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    hint: "Supabase → Project Settings → API → service_role / secret key",
  },
  { name: "GEMINI_API_KEY", hint: "aistudio.google.com/apikey", check: (v) => (v.length >= 20 && !/\s/.test(v) ? null : "looks incomplete") },
  { name: "CRON_SECRET", hint: "a long random password you choose", check: (v) => (v.length >= 20 ? null : "too short") },
  { name: "ALLOWED_EMAILS", hint: "your email address", check: (v) => (v.includes("@") ? null : "should contain an email") },
];

async function checkDatabase(): Promise<{ ok: boolean; message: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return { ok: false, message: "skipped: Supabase settings missing" };
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/settings?select=user_id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { ok: true, message: "ok" };
    const body = await res.text();
    if (res.status === 401 || /invalid api key|jwt/i.test(body))
      return { ok: false, message: "SUPABASE_SERVICE_ROLE_KEY was rejected: copy the service_role / secret key again" };
    if (res.status === 404 || /PGRST205|does not exist|schema cache/i.test(body))
      return { ok: false, message: "tables missing: run supabase/migrations/0001_init.sql in the Supabase SQL Editor" };
    return { ok: false, message: `HTTP ${res.status}: ${body.slice(0, 160)}` };
  } catch (err) {
    return { ok: false, message: `cannot reach Supabase: ${String((err as Error)?.message ?? err).slice(0, 120)}` };
  }
}

/** Shows which settings are missing, never their values. */
export default async function SetupPage() {
  const rows = VARS.map((v) => {
    const raw = process.env[v.name];
    const value = raw?.trim() ?? "";
    let problem: string | null = null;
    if (!value) problem = "missing";
    else if (raw !== value) problem = "has spaces or a line break at the start/end";
    else if (v.check) problem = v.check(value);
    return { ...v, problem };
  });
  const db = await checkDatabase();
  const ok = rows.every((r) => !r.problem) && db.ok;

  return (
    <div className="mx-auto mt-10 max-w-lg">
      <h1 className="text-2xl font-bold tracking-tight">Setup check</h1>
      <p className="mt-1 text-sm text-muted">
        {ok
          ? "All settings are present. If the app still fails, open Vercel → your project → Logs."
          : "Some settings are missing or wrong. Fix them in Vercel → your project → Settings → Environment Variables, then Deployments → ⋯ → Redeploy."}
      </p>
      <ul className="mt-6 divide-y divide-line text-sm">
        {rows.map((r) => (
          <li key={r.name} className="py-3">
            <div className="flex items-center justify-between gap-3">
              <code className="font-medium">{r.name}</code>
              <span className={r.problem ? "text-red-600 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
                {r.problem ?? "ok"}
              </span>
            </div>
            <div className="mt-0.5 text-xs text-muted">{r.hint}</div>
          </li>
        ))}
        <li className="py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">Database connection and tables</span>
            <span className={db.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
              {db.ok ? "ok" : "problem"}
            </span>
          </div>
          {!db.ok && <div className="mt-0.5 text-xs text-red-600 dark:text-red-400">{db.message}</div>}
        </li>
      </ul>
      <p className="mt-6 text-xs text-muted">
        Note: values starting with NEXT_PUBLIC_ are built into the app, so after changing them you must Redeploy.
      </p>
      {ok && (
        <a href="/login" className="mt-4 inline-block rounded-lg bg-accent px-4 py-2 font-semibold text-bg">Go to sign in</a>
      )}
    </div>
  );
}
