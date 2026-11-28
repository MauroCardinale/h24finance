import { adminDb } from "@/lib/supabase/admin";

export async function logLlmUsage(row: {
  provider: string;
  model: string;
  purpose: string;
  input_tokens?: number | null;
  output_tokens?: number | null;
  ok: boolean;
  error?: string;
}) {
  try {
    await adminDb().from("llm_usage").insert(row);
  } catch {
    // Logging must never break the pipeline.
  }
}
