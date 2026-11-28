import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { SOURCE_CATEGORIES, type SourceConfig } from "@/lib/types";

const sourceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id: solo minuscole, numeri e trattini"),
  name: z.string().min(1),
  feed_url: z.string().url().or(z.literal("")).nullish(),
  fallback: z.string().nullish(),
  category: z.enum(SOURCE_CATEGORIES),
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  language: z.string().min(2),
  paywall: z.boolean().default(false),
  full_text: z.boolean().default(false),
  enabled: z.boolean().default(true),
});

const fileSchema = z.object({ sources: z.array(sourceSchema).min(1) });

/** Parses and validates the YAML text of sources.yaml. Throws with a readable message. */
export function parseSources(yamlText: string): SourceConfig[] {
  const parsed = fileSchema.safeParse(parse(yamlText));
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`sources.yaml non valido: ${issues}`);
  }
  const seen = new Set<string>();
  return parsed.data.sources.map((s) => {
    if (seen.has(s.id)) throw new Error(`sources.yaml: id duplicato "${s.id}"`);
    seen.add(s.id);
    if (!s.feed_url && !s.fallback) {
      throw new Error(`sources.yaml: "${s.id}" non ha né feed_url né fallback`);
    }
    return {
      id: s.id,
      name: s.name,
      feed_url: s.feed_url || null,
      fallback: s.fallback || null,
      category: s.category,
      tier: s.tier,
      language: s.language,
      // Paywalled sources are never read in full, whatever the file says.
      paywall: s.paywall,
      full_text: s.full_text && !s.paywall,
      enabled: s.enabled,
    };
  });
}

export function loadSources(): SourceConfig[] {
  const file = path.join(process.cwd(), "sources.yaml");
  return parseSources(readFileSync(file, "utf8"));
}

/** Google News RSS search, restricted to the last day. Used when a source has no working feed. */
export function googleNewsUrl(query: string, language: string): string {
  const lang = ["it", "de", "fr"].includes(language) ? language : "en";
  const region = { it: "IT", de: "DE", fr: "FR", en: "US" }[lang]!;
  const q = encodeURIComponent(`${query} when:1d`);
  return `https://news.google.com/rss/search?q=${q}&hl=${lang}&gl=${region}&ceid=${region}:${lang}`;
}
