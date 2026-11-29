import type { Language } from "@/lib/types";

const dict = {
  brief: { en: "Brief", it: "Brief" },
  archive: { en: "Archive", it: "Archivio" },
  sources: { en: "Sources", it: "Fonti" },
  settings: { en: "Settings", it: "Impostazioni" },
  morningBrief: { en: "Morning brief", it: "Brief mattutino" },
  weekendRecap: { en: "Weekend recap", it: "Recap del weekend" },
  onDemand: { en: "Update", it: "Aggiornamento" },
  topicBrief: { en: "Topic brief", it: "Brief su tema" },
  topStories: { en: "What matters today", it: "Le notizie che contano oggi" },
  topStoriesCompact: { en: "Top stories", it: "Notizie principali" },
  whyItMatters: { en: "Why it matters", it: "Perché conta" },
  singleSource: { en: "Single source", it: "Fonte unica" },
  headlineOnly: { en: "Headline only", it: "Basato sul titolo" },
  headlineOnlyHint: {
    en: "All sources are paywalled: this summary uses only their headline and feed abstract.",
    it: "Tutte le fonti sono a pagamento: il riassunto usa solo titolo e abstract del feed.",
  },
  opinion: { en: "Opinion", it: "Opinione" },
  paywall: { en: "paywall", it: "paywall" },
  concept: { en: "Concept of the day", it: "Concetto del giorno" },
  talkingPoint: { en: "Interview talking point", it: "Talking point da colloquio" },
  markets: { en: "Markets", it: "Mercati" },
  agenda: { en: "Today's agenda", it: "Agenda di oggi" },
  comingPhase2: { en: "Coming in phase 2: live data from a market API.", it: "In arrivo nella fase 2: dati da API di mercato." },
  agendaPhase2: { en: "Coming in phase 2: macro releases, central bank meetings, earnings.", it: "In arrivo nella fase 2: dati macro, riunioni delle banche centrali, trimestrali." },
  noMorning: { en: "No morning brief yet today. It is generated automatically at your chosen time.", it: "Ancora nessun brief mattutino oggi. Viene generato in automatico all'orario scelto." },
  whatHappened: { en: "What happened?", it: "Cosa è successo?" },
  lastHours: { en: "Last", it: "Ultime" },
  hours: { en: "hours", it: "ore" },
  generate: { en: "Generate brief", it: "Genera brief" },
  generating: { en: "Collecting the latest news and writing your brief… (1-2 minutes, up to 4 if Gemini is busy)", it: "Raccolgo le ultime notizie e scrivo il brief… (1-2 minuti, fino a 4 se Gemini è sovraccarico)" },
  askPlaceholder: { en: 'e.g. "brief on ECB" or "what happened in the last 6 hours?"', it: 'es. "brief su BCE" o "cosa è successo nelle ultime 6 ore?"' },
  allCategories: { en: "All", it: "Tutte" },
  empty: { en: "No stories found in this window. Try a longer window, or check that ingestion is running (Sources page).", it: "Nessuna notizia in questa finestra. Prova una finestra più lunga o controlla che la raccolta funzioni (pagina Fonti)." },
  validationFailed: { en: "The AI answer did not pass the source check, so nothing was shown. Try again.", it: "La risposta dell'IA non ha superato il controllo delle fonti, quindi non mostro nulla. Riprova." },
  search: { en: "Search past briefs", it: "Cerca nei brief passati" },
  generatedAt: { en: "Generated", it: "Generato" },
  basedOn: { en: "Based on", it: "Basato su" },
  storiesFrom: { en: "stories", it: "storie" },
  articles: { en: "articles", it: "articoli" },
} as const;

export type Key = keyof typeof dict;
export function t(key: Key, lang: Language): string {
  return dict[key][lang];
}

export function fmtDateTime(iso: string, lang: Language, timeZone = "Europe/Rome"): string {
  return new Intl.DateTimeFormat(lang === "it" ? "it-IT" : "en-GB", {
    timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

export function fmtTime(iso: string, lang: Language, timeZone = "Europe/Rome"): string {
  return new Intl.DateTimeFormat(lang === "it" ? "it-IT" : "en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}
