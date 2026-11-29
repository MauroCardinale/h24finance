"use client";

import { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export default function LoginPage() {
  const [email, setEmail] = useState("");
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
    setState("sending");
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!url || !key) {
      window.location.href = "/setup";
      return;
    }
    const supabase = createBrowserClient(url, key);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError(error.message);
      setState("error");
    } else setState("sent");
  }

  return (
    <div className="mx-auto mt-16 max-w-sm">
      <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-muted">We send you a one-time sign-in link. No password.</p>
      {state === "sent" ? (
        <p className="mt-6 rounded-lg bg-surface p-4 text-sm">Check your inbox and open the link on this device.</p>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-3">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-base outline-none focus:border-accent" />
          <button disabled={state === "sending"} className="w-full rounded-lg bg-accent px-4 py-2.5 font-semibold text-bg disabled:opacity-60">
            {state === "sending" ? "Sending…" : "Send sign-in link"}
          </button>
        </form>
      )}
      {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
