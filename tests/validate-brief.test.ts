import { describe, expect, it } from "vitest";
import { validateBrief, type StoryContext } from "@/lib/brief/validate";
import type { Citation } from "@/lib/brief/types";

const cit = (id: number, source = "Reuters"): Citation => ({
  article_id: id, source_id: source.toLowerCase(), source_name: source, url: `https://e.com/${id}`,
  title: `t${id}`, published_at: "2026-11-28T08:00:00Z", paywall: false, tier: 1,
});
const stories = new Map<number, StoryContext>([
  [1, { id: 1, category: "macro_central_banks", single_source: false, is_opinion: false, citations: [cit(10), cit(11, "FT")] }],
  [2, { id: 2, category: "deals_ib", single_source: true, is_opinion: false, citations: [cit(20)] }],
]);
const opts = { maxTop: 5, maxPerSection: 4, allowExtras: true };

describe("brief validation (no invented facts)", () => {
  it("keeps only citations that belong to the story; sources come from our DB", () => {
    const v = validateBrief({
      top: [{ story_id: 1, headline: "ECB holds", what: "Rates unchanged.", why: "Signals patience.", article_ids: [10, 20, 999] }],
      sections: [],
    }, stories, opts);
    expect(v.top).toHaveLength(1);
    expect(v.top[0].citations.map((c) => c.article_id)).toEqual([10]);
    expect(v.top[0].citations[0].url).toBe("https://e.com/10");
  });

  it("drops items with no valid citation or about unknown stories", () => {
    const v = validateBrief({
      top: [
        { story_id: 1, headline: "x", what: "y", article_ids: [999] },
        { story_id: 77, headline: "made up", what: "invented", article_ids: [10] },
      ],
      sections: [],
    }, stories, opts);
    expect(v.top).toEqual([]);
  });

  it("does not repeat a story across top and sections; ignores unknown categories", () => {
    const v = validateBrief({
      top: [{ story_id: 2, headline: "Deal", what: "A deal.", article_ids: [20] }],
      sections: [
        { category: "deals_ib", items: [{ story_id: 2, headline: "Deal again", what: "dup", article_ids: [20] }] },
        { category: "gossip", items: [{ story_id: 1, headline: "x", what: "y", article_ids: [10] }] },
      ],
    }, stories, opts);
    expect(v.top).toHaveLength(1);
    expect(v.sections).toEqual([]);
    expect(v.top[0].single_source).toBe(true);
  });

  it("concept and talking point need at least one real citation", () => {
    const v = validateBrief({
      top: [], sections: [],
      concept: { term: "Deposit facility rate", explanation: "The rate banks earn…", article_ids: [10] },
      talking_point: { title: "TP", text: "…", article_ids: [404] },
    }, stories, opts);
    expect(v.concept?.title).toBe("Deposit facility rate");
    expect(v.talking_point).toBeNull();
  });

  it("extras are not allowed in compact briefs", () => {
    const v = validateBrief({
      top: [], sections: [], concept: { term: "x", explanation: "y", article_ids: [10] },
    }, stories, { ...opts, allowExtras: false });
    expect(v.concept).toBeNull();
  });
});
