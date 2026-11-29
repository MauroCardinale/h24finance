import { GoogleGenAI } from "@google/genai";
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

export async function generateJson<T>(req: LlmJsonRequest): Promise<T> {
  const model = req.model === "fast" ? env.fastModel() : env.smartModel();
  try {
    const res = await withRetry(() =>
      client().models.generateContent({
        model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: req.schema,
          temperature: req.temperature ?? 0.2,
        },
      }),
    );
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
