/**
 * Understands free-text requests such as:
 *   "cosa è successo nelle ultime 6 ore?"  → window 6h
 *   "what happened in the last 2 hours"    → window 2h
 *   "brief su BCE" / "brief on fintech"    → topic brief
 *   "brief su fintech italiane ultime 12 ore" → topic + window
 */
export interface ParsedRequest {
  windowHours: number;
  topic: string | null;
}

const ALLOWED_WINDOWS = [2, 6, 12, 24, 48, 72];

export function snapWindow(hours: number): number {
  return ALLOWED_WINDOWS.reduce((best, w) => (Math.abs(w - hours) < Math.abs(best - hours) ? w : best), 24);
}

export function parseBriefRequest(text: string, defaultWindow = 24): ParsedRequest {
  const t = text.trim();
  let windowHours = defaultWindow;

  const hours = t.match(/(\d{1,3})\s*(h\b|ore\b|ora\b|hours?\b|hrs?\b)/i);
  const days = t.match(/(\d{1,2})\s*(giorni|giorno|days?)\b/i);
  if (hours) windowHours = snapWindow(Number(hours[1]));
  else if (days) windowHours = snapWindow(Number(days[1]) * 24);
  else if (/\b(ieri|yesterday|ultime 24|last day)\b/i.test(t)) windowHours = 24;

  let topic: string | null = null;
  const m = t.match(/\bbrief\s+(?:su|sul|sulla|sui|sulle|sugli|on|about)\s+(.+)$/i);
  if (m) {
    topic = m[1]
      .replace(/\b(nelle|negli|in the)?\s*(ultime|ultimi|last)\s+\d+\s*\w+\??/gi, "")
      .replace(/[?.!]+$/, "")
      .trim();
    if (!topic) topic = null;
  }
  return { windowHours, topic };
}
