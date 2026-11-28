/**
 * Ranking: how important is a story right now?
 * Transparent formula, so you can tune the weights:
 *
 *   base   = sources + tier + impact + watchlist
 *   score  = base × recency × (0.6 if opinion)
 *
 * - sources:   1.5 × log2(1 + number of distinct sources)
 * - tier:      tier 1 → 1.5, tier 2 → 0.75, tier 3 → 0
 * - impact:    1.5 per impact level (0-3) set by the classifier
 *              (central bank decisions, macro data, deals > $1bn, …)
 * - watchlist: +2 if a tag/title matches your watchlist
 * - recency:   halves roughly every 12 hours since the story was last updated
 */

export const DEFAULT_WATCHLIST = [
  "Italy", "Italia", "Switzerland", "Svizzera", "Eurozone", "Eurozona",
  "M&A", "private equity", "venture capital", "VC", "fintech",
  "construction", "costruzioni", "real estate", "immobiliare",
];

export interface RankInput {
  source_count: number;
  best_tier: number;
  impact: number;
  is_opinion: boolean;
  last_seen_at: string;
  title: string;
  tags: string[];
}

export function matchesWatchlist(input: Pick<RankInput, "title" | "tags">, watchlist: string[]): boolean {
  const hay = [input.title, ...input.tags].join(" | ").toLowerCase();
  return watchlist.some((w) => {
    const term = w.toLowerCase();
    return term.length <= 3
      ? new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\&]/g, "\\$&")}([^a-z]|$)`).test(hay)
      : hay.includes(term);
  });
}

export function rankScore(input: RankInput, now = new Date(), watchlist = DEFAULT_WATCHLIST): number {
  const sources = 1.5 * Math.log2(1 + Math.max(1, input.source_count));
  const tier = input.best_tier === 1 ? 1.5 : input.best_tier === 2 ? 0.75 : 0;
  const impact = 1.5 * Math.max(0, Math.min(3, input.impact));
  const watch = matchesWatchlist(input, watchlist) ? 2 : 0;
  const ageHours = Math.max(0, (now.getTime() - new Date(input.last_seen_at).getTime()) / 3_600_000);
  const recency = Math.pow(0.5, ageHours / 12);
  const opinion = input.is_opinion ? 0.6 : 1;
  return Number(((sources + tier + impact + watch) * recency * opinion).toFixed(4));
}
