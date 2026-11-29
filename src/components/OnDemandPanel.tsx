"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIES, CATEGORY_LABELS, type Category, type Language } from "@/lib/types";
import { t } from "@/lib/i18n";

const WINDOWS = [2, 6, 12, 24];

export function OnDemandPanel({ defaultLanguage }: { defaultLanguage: Language }) {
  const router = useRouter();
  const [lang, setLang] = useState<Language>(defaultLanguage);
  const [windowHours, setWindowHours] = useState(6);
  const [categories, setCategories] = useState<Category[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ windowHours, categories, language: lang, text: text || undefined }),
      });
      const raw = await res.text();
      let data: { id?: number; error?: string; detail?: string } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        setError(
          res.status === 504 || /timeout/i.test(raw)
            ? lang === "it" ? "Il brief ha impiegato troppo tempo. Riprova con una finestra più corta." : "The brief took too long. Try a shorter window."
            : `${lang === "it" ? "Errore del server" : "Server error"} (HTTP ${res.status}).`,
        );
        return;
      }
      if (!res.ok) {
        const busy = /503|UNAVAILABLE|high demand/i.test(String(data.detail ?? ""));
        setError(
          busy
            ? lang === "it" ? "I modelli Gemini gratuiti sono sovraccarichi in questo momento. Riprova tra qualche minuto." : "Gemini's free models are overloaded right now. Try again in a few minutes."
            : data.error === "rate_limited"
            ? lang === "it" ? "Limite del piano gratuito raggiunto: riprova tra un minuto." : "Free-tier limit reached: try again in a minute."
            : (lang === "it" ? "Errore nella generazione: " : "Generation failed: ") + (data.detail ?? data.error),
        );
        return;
      }
      router.push(`/brief/${data.id}`);
    } catch {
      setError(lang === "it" ? "Errore di rete." : "Network error.");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (c: Category) =>
    setCategories((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm transition ${active ? "border-accent bg-accent text-bg" : "border-line text-muted hover:text-ink"}`;

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{t("whatHappened", lang)}</h2>
        <div className="flex overflow-hidden rounded-full border border-line text-xs">
          {(["en", "it"] as Language[]).map((l) => (
            <button type="button" key={l} onClick={() => setLang(l)}
              className={`px-2.5 py-1 uppercase ${lang === l ? "bg-ink text-bg" : "text-muted"}`}>{l}</button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{t("lastHours", lang)}</span>
        {WINDOWS.map((w) => (
          <button type="button" key={w} onClick={() => setWindowHours(w)} className={chip(windowHours === w)}>{w}h</button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => setCategories([])} className={chip(categories.length === 0)}>
          {t("allCategories", lang)}
        </button>
        {CATEGORIES.map((c) => (
          <button type="button" key={c} onClick={() => toggle(c)} className={chip(categories.includes(c))}>
            {CATEGORY_LABELS[c][lang]}
          </button>
        ))}
      </div>

      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("askPlaceholder", lang)}
        className="mt-3 w-full rounded-lg border border-line bg-bg px-3 py-2 text-base outline-none focus:border-accent"
      />

      <button type="submit" disabled={busy}
        className="mt-3 w-full rounded-lg bg-accent px-4 py-2.5 font-semibold text-bg disabled:opacity-60">
        {busy ? t("generating", lang) : t("generate", lang)}
      </button>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  );
}
