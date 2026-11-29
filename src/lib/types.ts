export const CATEGORIES = [
  "markets",
  "macro_central_banks",
  "deals_ib",
  "corporate_earnings",
  "startup_vc",
  "tech_ai_business",
  "italy",
  "swiss_europe",
  "geopolitics",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, { en: string; it: string }> = {
  markets: { en: "Markets", it: "Mercati" },
  macro_central_banks: { en: "Macro & central banks", it: "Macro & banche centrali" },
  deals_ib: { en: "Deals & IB", it: "Deal & IB" },
  corporate_earnings: { en: "Corporate & earnings", it: "Corporate & trimestrali" },
  startup_vc: { en: "Startups & VC", it: "Startup & VC" },
  tech_ai_business: { en: "Tech & AI business", it: "Tech & AI business" },
  italy: { en: "Italy", it: "Italia" },
  swiss_europe: { en: "Switzerland & Europe", it: "Svizzera & Europa" },
  geopolitics: { en: "Geopolitics", it: "Geopolitica" },
};

export const IMPACT_REASONS = [
  "central_bank_decision",
  "macro_data",
  "deal_over_1bn",
  "major_earnings",
  "regulation_policy",
  "large_market_move",
] as const;
export type ImpactReason = (typeof IMPACT_REASONS)[number];

export type Language = "en" | "it";

export const SOURCE_CATEGORIES = [
  "finance_intl",
  "italy",
  "swiss_europe",
  "startup_vc",
  "institutional",
] as const;
export type SourceCategory = (typeof SOURCE_CATEGORIES)[number];

export interface SourceConfig {
  id: string;
  name: string;
  feed_url: string | null;
  fallback: string | null;
  category: SourceCategory;
  tier: 1 | 2 | 3;
  language: string;
  paywall: boolean;
  full_text: boolean;
  enabled: boolean;
}

/** An article as it comes out of a feed, before it is stored. */
export interface NormalizedArticle {
  source_id: string;
  url: string;
  url_hash: string;
  title: string;
  abstract: string | null;
  language: string;
  author: string | null;
  published_at: string; // ISO
  is_opinion: boolean;
}

export interface StoryRow {
  id: number;
  title: string;
  title_en: string | null;
  title_it: string | null;
  category: Category | null;
  is_opinion: boolean;
  impact: number;
  impact_reasons: string[];
  source_count: number;
  best_tier: number;
  single_source: boolean;
  rank_score: number;
  first_seen_at: string;
  last_seen_at: string;
}

export interface ArticleRow {
  id: number;
  source_id: string;
  url: string;
  title: string;
  abstract: string | null;
  full_text: string | null;
  language: string | null;
  published_at: string;
  is_opinion: boolean;
  story_id: number | null;
}
