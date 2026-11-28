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

/** Shows which settings are missing, never their values. */
export default function SetupPage() {
  const rows = VARS.map((v) => {
    const raw = process.env[v.name];
    const value = raw?.trim() ?? "";
    let problem: string | null = null;
    if (!value) problem = "missing";
    else if (raw !== value) problem = "has spaces or a line break at the start/end";
    else if (v.check) problem = v.check(value);
    return { ...v, problem };
  });
  const ok = rows.every((r) => !r.problem);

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
