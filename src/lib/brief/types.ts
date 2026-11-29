import type { Category, Language } from "@/lib/types";

export type BriefKind = "morning" | "on_demand" | "topic";

export interface Citation {
  article_id: number;
  source_id: string;
  source_name: string;
  url: string;
  title: string;
  published_at: string;
  paywall: boolean;
  tier: number;
}

export interface BriefItem {
  story_id: number;
  category: Category | null;
  headline: string;
  what: string;
  why: string | null;
  citations: Citation[];
  /** All cited sources are paywalled: we only read their headline and feed abstract. */
  headline_only?: boolean;
  single_source: boolean;
  is_opinion: boolean;
}

export interface BriefSection {
  category: Category;
  items: BriefItem[];
}

export interface BriefExtra {
  title: string;
  text: string;
  citations: Citation[];
}

export interface BriefContent {
  version: 1;
  kind: BriefKind;
  language: Language;
  window_hours: number;
  generated_at: string;
  topic: string | null;
  categories: Category[];
  weekend: boolean;
  top: BriefItem[];
  sections: BriefSection[];
  concept: BriefExtra | null;
  talking_point: BriefExtra | null;
  stats: { stories_considered: number; articles_considered: number };
  empty_reason: string | null;
}

/** What the LLM returns (before validation). Only ids and wording, never sources or links. */
export interface LlmBriefItem {
  story_id: number;
  headline: string;
  what: string;
  why?: string | null;
  article_ids: number[];
}
export interface LlmBrief {
  top: LlmBriefItem[];
  sections: { category: string; items: LlmBriefItem[] }[];
  concept?: { term: string; explanation: string; article_ids: number[] } | null;
  talking_point?: { title: string; text: string; article_ids: number[] } | null;
}
