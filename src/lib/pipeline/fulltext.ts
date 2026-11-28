import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { fetchText } from "@/lib/pipeline/feeds";
import { truncate } from "@/lib/pipeline/normalize";

/**
 * Reads the main text of a FREE article page (never called for paywalled sources).
 * Returns null if the page cannot be read. Text is capped to keep LLM costs low.
 */
export async function extractFullText(url: string, maxChars = 6000): Promise<string | null> {
  try {
    const html = await fetchText(url, 12000);
    const { document } = parseHTML(html);
    const article = new Readability(document as unknown as Document).parse();
    const text = article?.textContent?.replace(/\s+/g, " ").trim();
    if (!text || text.length < 200) return null;
    return truncate(text, maxChars);
  } catch {
    return null;
  }
}
