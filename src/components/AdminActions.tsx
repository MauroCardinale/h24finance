"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminActions() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(path: string, label: string) {
    setBusy(label);
    setMsg(null);
    try {
      const res = await fetch(path, { method: "POST" });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        const err = String(data.error ?? res.status);
        setMsg(/429|RESOURCE_EXHAUSTED|quota/i.test(err)
          ? "Gemini free-tier limit reached for this minute. Wait 1 minute and press again: what was saved is kept."
          : `Error: ${err.slice(0, 300)}`);
      }
      else if ("newArticles" in data)
        setMsg(`Done: ${data.newArticles} new articles, ${data.newStories} new stories, ${data.classified} classified.`);
      else setMsg("Feed check complete.");
      router.refresh();
    } catch {
      setMsg("Network error (the run may still finish in the background).");
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-lg border border-line px-3 py-2 text-sm font-medium hover:border-accent disabled:opacity-50";
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <button className={btn} disabled={!!busy} onClick={() => run("/api/admin/check-feeds", "check")}>
          {busy === "check" ? "Checking feeds…" : "Check all feeds"}
        </button>
        <button className={btn} disabled={!!busy} onClick={() => run("/api/admin/ingest", "ingest")}>
          {busy === "ingest" ? "Collecting news… (1-3 min)" : "Collect news now"}
        </button>
      </div>
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
    </div>
  );
}
