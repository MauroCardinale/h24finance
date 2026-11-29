"use client";

import { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) {
    window.location.href = "/setup";
    return null;
  }
  return createBrowserClient(url, key);
}

export default function LoginPage() {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("error");
    const reason = params.get("reason");
    if (code === "not_allowed") setError("This email is not allowed. Add it to ALLOWED_EMAILS in Vercel, then Redeploy.");
    if (code === "link")
      setError(
        "The sign-in link did not work. Request a new one and open it in this same browser." +
          (reason ? ` (Details: ${reason})` : ""),
      );
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = client();
    if (!supabase) return;
    setState("sending");
    setError(null);

    if (mode === "password") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(error.message === "Invalid login credentials" ? "Wrong email or password." : error.message);
        setState("error");
        return;
      }
      window.location.href = "/";
      return;
    }

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError(
        /rate limit/i.test(error.message)
          ? "Supabase's free email service allows only a few emails per hour. Use the password option, or try again later."
          : error.message,
      );
      setState("error");
    } else setState("sent");
  }

  const input = "w-full rounded-lg border border-line bg-bg px-3 py-2 text-base outline-none focus:border-accent";
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
      <div className="mt-4 flex overflow-hidden rounded-full border border-line text-sm">
        {(["password", "link"] as const).map((m) => (
          <button key={m} type="button" onClick={() => { setMode(m); setError(null); setState("idle"); }}
            className={`flex-1 px-3 py-1.5 ${mode === m ? "bg-ink text-bg" : "text-muted"}`}>
            {m === "password" ? "Password" : "Email link"}
          </button>
        ))}
      </div>

      {state === "sent" ? (
        <p className="mt-6 rounded-lg bg-surface p-4 text-sm">Check your inbox and open the link in this same browser.</p>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com" className={input} />
          {mode === "password" && (
            <input type="password" required autoComplete="current-password" value={password}
              onChange={(e) => setPassword(e.target.value)} placeholder="Password" className={input} />
          )}
          <button disabled={state === "sending"} className="w-full rounded-lg bg-accent px-4 py-2.5 font-semibold text-bg disabled:opacity-60">
            {state === "sending" ? "…" : mode === "password" ? "Sign in" : "Send sign-in link"}
          </button>
        </form>
      )}
      {mode === "password" && (
        <p className="mt-3 text-xs text-muted">
          The password is set in Supabase → Authentication → Users (see README).
        </p>
      )}
      {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
