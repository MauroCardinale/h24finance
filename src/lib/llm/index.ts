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

/** Retries rate-limit (429) and transient (5xx) errors with backoff. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String((err as Error)?.message ?? err);
      const retryable = /429|RESOURCE_EXHAUSTED|500|502|503|504|UNAVAILABLE|overloaded/i.test(msg);
      if (!retryable || i === attempts - 1) break;
      await sleep(2000 * 2 ** i);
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

/** Embeds texts (any language) into normalized 768-dim vectors. */
export async function embedTexts(
  texts: string[],
  taskType: "CLUSTERING" | "RETRIEVAL_QUERY" | "RETRIEVAL_DOCUMENT" = "CLUSTERING",
): Promise<number[][]> {
  const out: number[][] = [];
  const model = env.embeddingModel();
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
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
