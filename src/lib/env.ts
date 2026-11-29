/** Reads configuration from environment variables (see .env.example). */

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return v;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  geminiApiKey: () => required("GEMINI_API_KEY"),
  cronSecret: () => required("CRON_SECRET"),

  /** Comma-separated list of emails allowed to sign in. */
  allowedEmails: (): string[] =>
    (process.env.ALLOWED_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),

  /** Fast model: classification of stories. */
  fastModel: () => process.env.LLM_FAST_MODEL?.trim() || "gemini-3.8-flash-lite",
  /** Capable model: briefs. */
  smartModel: () => process.env.LLM_SMART_MODEL?.trim() || "gemini-3.8-flash",
  embeddingModel: () => process.env.EMBEDDING_MODEL || "gemini-embedding-001",

  /** Cosine similarity above which two articles are the same story. */
  clusterThreshold: () => Number(process.env.CLUSTER_THRESHOLD || "0.86"),
  /** Max new articles processed per run (free-tier embedding limit); the rest wait for the next run. */
  maxArticlesPerRun: () => Number(process.env.MAX_ARTICLES_PER_RUN || "170"),
  /** Max number of full-text page fetches per ingestion run. */
  maxFullTextPerRun: () => Number(process.env.MAX_FULLTEXT_PER_RUN || "25"),
};

export const EMBEDDING_DIM = 768;
