import { describe, expect, it } from "vitest";
import { clusterArticles, cosine, parseVector, toVectorLiteral } from "@/lib/pipeline/cluster";

const unit = (v: number[]) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const ecbA = unit([1, 0.05, 0]);
const ecbB = unit([0.98, 0.1, 0.02]); // same event, another outlet
const ipo = unit([0, 1, 0.1]);
const oil = unit([0.1, 0, 1]);

describe("clustering", () => {
  it("groups the same event from different sources into one story", () => {
    const r = clusterArticles([], [{ key: "a", embedding: ecbA }, { key: "b", embedding: ecbB }, { key: "c", embedding: ipo }], 0.9);
    expect(r.newClusters).toHaveLength(2);
    expect(r.assignments.get("a")).toEqual(r.assignments.get("b"));
    expect(r.assignments.get("c")).not.toEqual(r.assignments.get("a"));
  });

  it("attaches a new article to an existing story and updates its centroid", () => {
    const r = clusterArticles([{ storyId: 42, centroid: ecbA, size: 3 }], [{ key: "b", embedding: ecbB }, { key: "o", embedding: oil }], 0.9);
    expect(r.assignments.get("b")).toEqual({ kind: "existing", storyId: 42 });
    expect(r.assignments.get("o")).toEqual({ kind: "new", clusterIndex: 0 });
    const updated = r.updatedStories.get(42)!;
    expect(updated.added).toBe(1);
    expect(Math.hypot(...updated.centroid)).toBeCloseTo(1, 5);
  });

  it("respects the threshold", () => {
    expect(cosine(ecbA, ecbB)).toBeGreaterThan(0.99);
    const strict = clusterArticles([], [{ key: "a", embedding: ecbA }, { key: "b", embedding: ecbB }], 0.999);
    expect(strict.newClusters).toHaveLength(2);
  });

  it("round-trips pgvector literals", () => {
    expect(parseVector(toVectorLiteral([0.1, -0.25, 1]))).toEqual([0.1, -0.25, 1]);
    expect(parseVector("not a vector")).toBeNull();
  });
});
