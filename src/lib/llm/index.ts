import { GoogleGenAI, type ThinkingLevel } from "@google/genai";
import { env, EMBEDDING_DIM } from "@/lib/env";
import { logLlmUsage } from "@/lib/llm/usage";

/**
 * One small interface for every AI call in the app.
 * Today it is backed by Gemini (free tier); switching to another provider
 * (e.g. Claude) means writing one new implementation of these two functions.
 */
export interface LlmJsonRequest {
  model: "fast" | "smart";
  purpose: string;
  system: string;
  prompt: string;
  /** JSON Schema of the expected answer. */
  schema: Record<string, unknown>;
  temperature?: number;
}

let ai: GoogleGenAI | null = null;
function client() {
  if (!ai) ai = new GoogleGenAI({ apiKey: env.geminiApiKey() });
  return ai;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** How long the API asks us to wait ("retry in 40.3s" / retryDelay "40s"), in ms. */
export function retryDelayMs(message: string): number | null {
  const m = message.match(/retry in ([\d.]+)s/i) ?? message.match(/"retryDelay"\s*:\s*"(\d+)s"/);
  return m ? Math.ceil(Number(m[1]) * 1000) + 500 : null;
}

/** Retries rate-limit (429) and transient (5xx) errors, waiting as long as the API asks (max 65s). */
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String((err as Error)?.message ?? err);
      const retryable = /429|RESOURCE_EXHAUSTED|500|502|503|504|UNAVAILABLE|overloaded/i.test(msg);
      if (!retryable || i === attempts - 1) break;
      const wait = retryDelayMs(msg) ?? 2000 * 2 ** i;
      if (wait > 65_000) break;
      await sleep(wait);
    }
  }
  throw lastErr;
}

/**
 * Google retires model versions over time ("model X is no longer available").
 * When that happens we pick the newest available "flash-lite" (fast) or "flash" (smart) model
 * automatically, so the app keeps working without code changes.
 */
const resolved: Partial<Record<"fast" | "smart", string>> = {};

function isRetiredModelError(msg: string): boolean {
  return /404|NOT_FOUND|no longer available|not found for API version|is not supported/i.test(msg);
}

function versionOf(name: string): number[] {
  return (name.match(/gemini-([\d.]+)/)?.[1] ?? "0").split(".").map(Number);
}

function sortByVersionDesc(names: string[]): string[] {
  return [...names].sort((a, b) => {
    const va = versionOf(a), vb = versionOf(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) {
      const d = (vb[i] ?? 0) - (va[i] ?? 0);
      if (d) return d;
    }
    return 0;
  });
}

const FLASH = /^gemini-[\d.]+-flash$/;
const FLASH_LITE = /^gemini-[\d.]+-flash-lite$/;

/** All usable models for a task, best first: same family newest→oldest, then the other family. */
export function rankedCandidates(names: string[], kind: "fast" | "smart"): string[] {
  const clean = names.map((n) => n.replace(/^models\//, ""));
  const lite = sortByVersionDesc(clean.filter((n) => FLASH_LITE.test(n)));
  const flash = sortByVersionDesc(clean.filter((n) => FLASH.test(n)));
  return kind === "fast" ? [...lite, ...flash] : [...flash, ...lite];
}

export function pickNewest(names: string[], kind: "fast" | "smart"): string | null {
  const clean = names.map((n) => n.replace(/^models\//, ""));
  return sortByVersionDesc(clean.filter((n) => (kind === "fast" ? FLASH_LITE : FLASH).test(n)))[0] ?? null;
}

let modelNames: string[] | null = null;
async function listModelNames(): Promise<string[]> {
  if (modelNames) return modelNames;
  const names: string[] = [];
  const pager = await client().models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    if (m.name && (!m.supportedActions || m.supportedActions.includes("generateContent"))) names.push(m.name);
  }
  modelNames = names;
  return names;
}

async function discoverModel(kind: "fast" | "smart", errorMsg: string): Promise<string | null> {
  try {
    const best = rankedCandidates(await listModelNames(), kind)[0];
    if (best) return best;
  } catch {
    // fall through to the hint in the error message
  }
  const hint = errorMsg.match(/use models\/(gemini-[\w.-]+)/i)?.[1];
  return hint ?? null;
}

const FALLBACK = { fast: "gemini-3.8-flash-lite", smart: "gemini-3.8-flash" } as const;

/** "auto" (the default) = always the newest Flash / Flash-Lite model Google offers to this key. */
async function currentModel(kind: "fast" | "smart"): Promise<string> {
  if (resolved[kind]) return resolved[kind]!;
  const configured = kind === "fast" ? env.fastModel() : env.smartModel();
  if (configured !== "auto") return configured;
  resolved[kind] = (await discoverModel(kind, "")) ?? FALLBACK[kind];
  return resolved[kind]!;
}

/** The model actually in use (for the brief's footer and the usage log). */
const lastUsed: Partial<Record<"fast" | "smart", string>> = {};
export async function activeModel(kind: "fast" | "smart"): Promise<string> {
  return lastUsed[kind] ?? currentModel(kind);
}

function isOverloadedError(msg: string): boolean {
  return /503|UNAVAILABLE|overloaded|high demand|429|RESOURCE_EXHAUSTED|timed? ?out|abort|deadline/i.test(msg);
}

/** Known model names, used when the model list can't be read. Unknown ones just get skipped. */
const STATIC_CANDIDATES = {
  smart: ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.8-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-flash-lite-latest"],
  fast: ["gemini-3.8-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-flash-latest"],
} as const;

/** Models that were busy recently: skipped for 10 minutes so we don't wait on them again. */
const busyUntil = new Map<string, number>();
const BUSY_MS = 10 * 60_000;
/** Max time for one AI call, and for the whole request including backups. */
const CALL_TIMEOUT_MS = { fast: 45_000, smart: 60_000 } as const;
const TOTAL_BUDGET_MS = 170_000;

/** Order to try models in: the preferred one, then the others; recently busy ones go last. */
export function tryOrder(preferred: string, candidates: string[], busy: (m: string) => boolean): string[] {
  const all = [...new Set([preferred, ...candidates])];
  return [...all.filter((m) => !busy(m)), ...all.filter((m) => busy(m))];
}

export async function generateJson<T>(req: LlmJsonRequest): Promise<T> {
  const preferred = await currentModel(req.model);
  let listed: string[] = [];
  try {
    listed = rankedCandidates(await listModelNames(), req.model);
  } catch {
    listed = [];
  }
  const now = Date.now();
  const order = tryOrder(preferred, [...listed, ...STATIC_CANDIDATES[req.model]], (m) => (busyUntil.get(m) ?? 0) > now).slice(0, 6);

  const started = Date.now();
  let lastErr: unknown = new Error("No Gemini model available");
  let preferredRetired = false;
  for (const model of order) {
    const left = TOTAL_BUDGET_MS - (Date.now() - started);
    if (left < 15_000) break;
    try {
      const out = await generateJsonWith<T>(req, model, Math.min(CALL_TIMEOUT_MS[req.model], left));
      if (preferredRetired) resolved[req.model] = model; // switch for good
      lastUsed[req.model] = model;
      return out;
    } catch (err) {
      lastErr = err;
      const msg = String((err as Error)?.message ?? err);
      if (isOverloadedError(msg)) {
        busyUntil.set(model, Date.now() + BUSY_MS);
        continue;
      }
      if (isRetiredModelError(msg)) {
        if (model === preferred) preferredRetired = true;
        continue;
      }
      throw err; // a real error (bad prompt, bad key…): no point trying other models
    }
  }
  throw lastErr;
}

/** Models that rejected the thinking setting: we stop sending it to them. */
const noThinking = new Set<string>();

async function generateJsonWith<T>(req: LlmJsonRequest, model: string, timeoutMs: number): Promise<T> {
  const call = (withThinking: boolean) =>
    client().models.generateContent({
      model,
      contents: req.prompt,
      config: {
        httpOptions: { timeout: timeoutMs },
        abortSignal: AbortSignal.timeout(timeoutMs + 2_000),
        systemInstruction: req.system,
        responseMimeType: "application/json",
        responseJsonSchema: req.schema,
        temperature: req.temperature ?? 0.2,
        // Little "thinking": our tasks are summarising given text, and it keeps answers fast.
        ...(withThinking
          ? { thinkingConfig: { thinkingLevel: (req.model === "fast" ? "MINIMAL" : "LOW") as ThinkingLevel } }
          : {}),
      },
    });
  try {
    let res;
    try {
      res = await call(!noThinking.has(model));
    } catch (err) {
      const msg = String((err as Error)?.message ?? err);
      if (noThinking.has(model) || !/thinking/i.test(msg) || !/400|INVALID_ARGUMENT/i.test(msg)) throw err;
      noThinking.add(model);
      res = await call(false);
    }
    await logLlmUsage({
      provider: "gemini",
      model,
      purpose: req.purpose,
      input_tokens: res.usageMetadata?.promptTokenCount ?? null,
      output_tokens: res.usageMetadata?.candidatesTokenCount ?? null,
      ok: true,
    });
    const text = res.text ?? "";
    return JSON.parse(text) as T;
  } catch (err) {
    await logLlmUsage({
      provider: "gemini",
      model,
      purpose: req.purpose,
      ok: false,
      error: String((err as Error)?.message ?? err).slice(0, 500),
    });
    throw err;
  }
}

/**
 * Gemini's free tier counts EACH text as one embedding request, max 100 per minute.
 * So we send at most 90 texts, then wait a minute before the next 90.
 */
const EMBED_BATCH = 90;
const EMBED_PAUSE_MS = 61_000;

/** Embeds texts (any language) into normalized 768-dim vectors. */
export async function embedTexts(
  texts: string[],
  taskType: "CLUSTERING" | "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT" = "CLUSTERING",
): Promise<number[][]> {
  const out: number[][] = [];
  const model = env.embeddingModel();
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    if (i > 0) await sleep(EMBED_PAUSE_MS);
    const batch = texts.slice(i, i + EMBED_BATCH);
    const res = await withRetry(() =>
      client().models.embedContent({
        model,
        contents: batch,
        config: { outputDimensionality: EMBEDDING_DIM, taskType },
      }),
    );
    const vectors = (res.embeddings ?? []).map((e) => normalize(e.values ?? []));
    if (vectors.length !== batch.length) throw new Error("Embedding count mismatch");
    out.push(...vectors);
  }
  await logLlmUsage({ provider: "gemini", model, purpose: "embedding", ok: true });
  return out;
}

export function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
