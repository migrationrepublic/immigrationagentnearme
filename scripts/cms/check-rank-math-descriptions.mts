/**
 * Read-only: runs the CMS port of Rank Math's description logic on the
 * WordPress source data (database extract) and compares every result with
 * what the live site prints (baselines). Proves the port before it is used.
 *
 *   pnpm tsx --conditions=react-server scripts/cms/check-rank-math-descriptions.mts
 */
import { readFileSync } from "node:fs";

const { rankMathAutoDescription, rankMathSavedDescription } = await import("../../src/modules/cms/core/rank-math");
const { decodeEntities } = await import("../../src/modules/cms/core/text");

const REF = "migration/wordpress/reference";
type Post = { post_type: string; post_status: string; post_name: string; post_excerpt: string };
const db = JSON.parse(readFileSync(`${REF}/db-source.json`, "utf8")) as { posts: Record<string, Post>; meta: Record<string, Record<string, string[]>> };
const content = JSON.parse(readFileSync(`${REF}/db-source-content.json`, "utf8")) as Record<string, string>;
const heads = new Map<string, { description: string }>();
for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const)
  for (const b of JSON.parse(readFileSync(`migration/wordpress/${file}`, "utf8"))[key]) if (!heads.has(String(b.wpId))) heads.set(String(b.wpId), b.head);

const counts: Record<string, number> = {};
const bad: string[] = [];
for (const [id, p] of Object.entries(db.posts)) {
  if (!["post", "page"].includes(p.post_type) || p.post_status !== "publish" || !heads.has(id)) continue;
  const m = db.meta[id] ?? {};
  const saved = m.rank_math_description?.[0] ?? "";
  const kind = saved ? "saved" : p.post_excerpt ? "excerpt" : "auto";
  const mine = saved
    ? rankMathSavedDescription(saved)
    : p.post_excerpt
      ? rankMathSavedDescription(p.post_excerpt)
      : rankMathAutoDescription(content[id] ?? "", m.rank_math_focus_keyword?.[0] ?? "");
  const live = decodeEntities(heads.get(id)!.description);
  const ok = mine === live;
  counts[`${kind} ${ok ? "identical" : "DIFFERENT"}`] = (counts[`${kind} ${ok ? "identical" : "DIFFERENT"}`] ?? 0) + 1;
  if (!ok) bad.push(`${p.post_name}\n   live: ${JSON.stringify(live.slice(0, 120))}\n   cms:  ${JSON.stringify(mine.slice(0, 120))}`);
}
console.log(counts);
console.log(bad.slice(0, 10).join("\n"));
