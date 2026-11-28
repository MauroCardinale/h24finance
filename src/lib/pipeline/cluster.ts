/**
 * Groups articles about the same event into "stories".
 * Each story has a centroid (the average of its articles' embeddings);
 * a new article joins the most similar story if similarity >= threshold,
 * otherwise it starts a new story. Pure function: easy to test.
 */

export interface ClusterCandidate {
  storyId: number;
  centroid: number[];
  size: number;
}

export interface ClusterInput {
  key: string; // e.g. url_hash
  embedding: number[];
}

export type Assignment = { kind: "existing"; storyId: number } | { kind: "new"; clusterIndex: number };

export interface ClusterResult {
  assignments: Map<string, Assignment>;
  /** New stories to create, with the keys of their articles. */
  newClusters: { centroid: number[]; keys: string[] }[];
  /** Existing stories whose centroid changed. */
  updatedStories: Map<number, { centroid: number[]; added: number }>;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function mergeCentroid(centroid: number[], size: number, v: number[]): number[] {
  const merged = centroid.map((c, i) => (c * size + v[i]) / (size + 1));
  const n = Math.sqrt(merged.reduce((s, x) => s + x * x, 0)) || 1;
  return merged.map((x) => x / n);
}

export function clusterArticles(
  existing: ClusterCandidate[],
  items: ClusterInput[],
  threshold: number,
): ClusterResult {
  type Live = { ref: Assignment; centroid: number[]; size: number };
  const live: Live[] = existing.map((s) => ({
    ref: { kind: "existing", storyId: s.storyId },
    centroid: s.centroid,
    size: s.size,
  }));
  const assignments = new Map<string, Assignment>();
  const newClusters: ClusterResult["newClusters"] = [];
  const updatedStories: ClusterResult["updatedStories"] = new Map();

  for (const item of items) {
    let best = -1;
    let bestSim = -Infinity;
    for (let i = 0; i < live.length; i++) {
      const sim = cosine(item.embedding, live[i].centroid);
      if (sim > bestSim) {
        bestSim = sim;
        best = i;
      }
    }

    if (best >= 0 && bestSim >= threshold) {
      const target = live[best];
      target.centroid = mergeCentroid(target.centroid, target.size, item.embedding);
      target.size += 1;
      assignments.set(item.key, target.ref);
      if (target.ref.kind === "existing") {
        const prev = updatedStories.get(target.ref.storyId);
        updatedStories.set(target.ref.storyId, { centroid: target.centroid, added: (prev?.added ?? 0) + 1 });
      } else {
        const c = newClusters[target.ref.clusterIndex];
        c.centroid = target.centroid;
        c.keys.push(item.key);
      }
    } else {
      const ref: Assignment = { kind: "new", clusterIndex: newClusters.length };
      newClusters.push({ centroid: item.embedding, keys: [item.key] });
      live.push({ ref, centroid: item.embedding, size: 1 });
      assignments.set(item.key, ref);
    }
  }

  return { assignments, newClusters, updatedStories };
}

/** pgvector returns vectors as the string "[0.1,0.2,...]". */
export function parseVector(v: unknown): number[] | null {
  if (Array.isArray(v)) return v as number[];
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as number[];
    } catch {
      return null;
    }
  }
  return null;
}

export function toVectorLiteral(v: number[]): string {
  return `[${v.map((x) => Number(x.toFixed(6))).join(",")}]`;
}
