/**
 * Checks every source in sources.yaml without touching the database.
 * Usage: npm run check-feeds
 */
import { loadSources } from "../src/lib/pipeline/sources";
import { fetchSource, mapLimit } from "../src/lib/pipeline/feeds";

async function main() {
  const sources = loadSources().filter((s) => s.enabled);
  console.log(`Checking ${sources.length} sources…\n`);
  const results = await mapLimit(sources, 6, (s) => fetchSource(s));
  const icon = { ok: "OK      ", fallback: "FALLBACK", dead: "DEAD    " } as const;
  for (const r of results) {
    console.log(`${icon[r.status]}  ${r.source.name.padEnd(22)} ${String(r.articles.length).padStart(3)} recent items${r.error ? `   (${r.error})` : ""}`);
  }
  const dead = results.filter((r) => r.status === "dead");
  const fb = results.filter((r) => r.status === "fallback");
  console.log(`\n${results.length - dead.length - fb.length} ok, ${fb.length} via Google News fallback, ${dead.length} dead.`);
  if (dead.length) process.exitCode = 1;
}

main();
