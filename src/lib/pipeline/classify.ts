import { CATEGORIES, IMPACT_REASONS, type Category } from "@/lib/types";
import { generateJson } from "@/lib/llm";

export interface StoryForClassification {
  id: number;
  articles: { source: string; title: string; abstract: string | null }[];
}

export interface Classification {
  id: number;
  category: Category;
  title_en: string;
  title_it: string;
  is_opinion: boolean;
  impact: number;
  impact_reasons: string[];
  companies: string[];
  countries: string[];
  sectors: string[];
  topics: string[];
}

const schema = {
  type: "object",
  properties: {
    stories: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          category: { type: "string", enum: [...CATEGORIES] },
          title_en: { type: "string", description: "Neutral factual headline in English, max 14 words" },
          title_it: { type: "string", description: "Stesso titolo in italiano, max 14 parole" },
          is_opinion: { type: "boolean" },
          impact: { type: "integer", minimum: 0, maximum: 3 },
          impact_reasons: { type: "array", items: { type: "string", enum: [...IMPACT_REASONS] } },
          companies: { type: "array", items: { type: "string" } },
          countries: { type: "array", items: { type: "string" } },
          sectors: { type: "array", items: { type: "string" } },
          topics: { type: "array", items: { type: "string" } },
        },
        required: ["id", "category", "title_en", "title_it", "is_opinion", "impact", "impact_reasons",
          "companies", "countries", "sectors", "topics"],
      },
    },
  },
  required: ["stories"],
} as const;

const SYSTEM = `You classify financial news stories for a finance student's news app.
Use ONLY the titles and abstracts given. Never add facts.
Categories:
- markets: stock/bond/FX/commodity/crypto market moves
- macro_central_banks: central banks, rates, inflation, GDP, jobs, fiscal policy
- deals_ib: M&A, IPOs, private equity, debt/equity issuance, bankers/advisers
- corporate_earnings: company results, guidance, management changes, strategy
- startup_vc: funding rounds, exits, VC funds, startup ecosystem
- tech_ai_business: business of tech and AI (not product reviews)
- italy: Italian economy/politics/companies when not better described above
- swiss_europe: Swiss or European economy/companies when not better described above
- geopolitics: wars, diplomacy, elections, sanctions, trade disputes, government crises (any country)
Impact (0-3): 3 = central bank rate decision, major macro release, deal > USD 1bn, market-wide move;
2 = significant for a sector or large company; 1 = notable; 0 = minor.
is_opinion = true for editorials, columns, op-eds, commentary.
Tags: companies (official short names), countries (English names), sectors, topics (short, lowercase).`;

export function buildClassificationPrompt(stories: StoryForClassification[]): string {
  return stories
    .map((s) => {
      const lines = s.articles
        .slice(0, 4)
        .map((a) => `  - [${a.source}] ${a.title}${a.abstract ? ` — ${a.abstract.slice(0, 280)}` : ""}`);
      return `Story id=${s.id}\n${lines.join("\n")}`;
    })
    .join("\n\n");
}

/** Keeps only well-formed results for ids we asked about. */
export function validateClassifications(raw: unknown, askedIds: number[]): Classification[] {
  const asked = new Set(askedIds);
  const list = (raw as { stories?: unknown[] })?.stories;
  if (!Array.isArray(list)) return [];
  const out: Classification[] = [];
  for (const r of list as Partial<Classification>[]) {
    if (typeof r?.id !== "number" || !asked.has(r.id)) continue;
    if (!CATEGORIES.includes(r.category as Category)) continue;
    const arr = (x: unknown) => (Array.isArray(x) ? x.filter((v) => typeof v === "string").slice(0, 8) : []);
    out.push({
      id: r.id,
      category: r.category as Category,
      title_en: String(r.title_en ?? "").slice(0, 200),
      title_it: String(r.title_it ?? "").slice(0, 200),
      is_opinion: Boolean(r.is_opinion),
      impact: Math.max(0, Math.min(3, Math.round(Number(r.impact) || 0))),
      impact_reasons: arr(r.impact_reasons).filter((x) => (IMPACT_REASONS as readonly string[]).includes(x)),
      companies: arr(r.companies),
      countries: arr(r.countries),
      sectors: arr(r.sectors),
      topics: arr(r.topics),
    });
    asked.delete(r.id);
  }
  return out;
}

export async function classifyStories(stories: StoryForClassification[]): Promise<Classification[]> {
  if (stories.length === 0) return [];
  const raw = await generateJson<unknown>({
    model: "fast",
    purpose: "classification",
    system: SYSTEM,
    prompt: buildClassificationPrompt(stories),
    schema: schema as unknown as Record<string, unknown>,
    temperature: 0,
  });
  return validateClassifications(raw, stories.map((s) => s.id));
}
