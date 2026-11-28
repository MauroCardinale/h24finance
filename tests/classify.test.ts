import { describe, expect, it } from "vitest";
import { buildClassificationPrompt, validateClassifications } from "@/lib/pipeline/classify";

describe("classification", () => {
  it("prompt includes story ids, sources and titles", () => {
    const p = buildClassificationPrompt([{ id: 7, articles: [{ source: "Reuters", title: "ECB holds", abstract: "Rates at 2%" }] }]);
    expect(p).toContain("Story id=7");
    expect(p).toContain("[Reuters] ECB holds — Rates at 2%");
  });

  it("keeps only valid results for the ids we asked", () => {
    const out = validateClassifications({
      stories: [
        { id: 7, category: "macro_central_banks", title_en: "ECB holds", title_it: "La BCE tiene", is_opinion: false,
          impact: 5, impact_reasons: ["central_bank_decision", "made_up"], companies: [], countries: ["Eurozone"], sectors: [], topics: ["rates"] },
        { id: 8, category: "macro_central_banks", title_en: "x", title_it: "x", is_opinion: false, impact: 1, impact_reasons: [], companies: [], countries: [], sectors: [], topics: [] },
        { id: 9, category: "sports", title_en: "x", title_it: "x", is_opinion: false, impact: 1, impact_reasons: [], companies: [], countries: [], sectors: [], topics: [] },
      ],
    }, [7, 9]);
    expect(out).toHaveLength(1);
    expect(out[0].impact).toBe(3);
    expect(out[0].impact_reasons).toEqual(["central_bank_decision"]);
  });
});
