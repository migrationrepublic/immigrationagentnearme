/**
 * Zero-diff check: every imported blog post vs what Google sees on the live
 * WordPress site today (migration/wordpress/blog-baseline.json).
 *
 *   pnpm cms:verify-blog
 *
 * The CMS head is rendered for the FINAL domain (the WordPress origin), so
 * titles, canonicals and URLs are compared like for like. Read-only.
 */
import { readFileSync, writeFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const baseline = JSON.parse(readFileSync("migration/wordpress/blog-baseline.json", "utf8"));
process.env.NEXT_PUBLIC_SITE_URL = baseline.source; // render for the final domain

const { db } = await import("../../src/modules/cms/services/db");
const { loadPost } = await import("../../src/modules/cms/services/post-data");
const { buildPostHead } = await import("../../src/modules/cms/services/seo-head");
const { parseLiveHead, liveKeywords } = await import("../../src/modules/cms/services/wp-import");

type Head = ReturnType<typeof parseLiveHead>;
const norm = (s: string) => (s ?? "").replace(/\s+/g, " ").trim();
const robotsSet = (s: string) => norm(s).toLowerCase().split(/\s*,\s*/).filter(Boolean).sort().join(", ");
const path = (u: string) => { try { return new URL(u).pathname; } catch { return u; } };

// Fields that must be identical, and how to compare them.
const FIELDS: [string, (h: Head) => string][] = [
  ["title", (h) => norm(h.title)],
  ["description", (h) => norm(h.description)],
  ["canonical", (h) => h.canonical],
  ["robots", (h) => robotsSet(h.robots)],
  ["og:title", (h) => norm(h.ogTitle)],
  ["og:description", (h) => norm(h.ogDescription)],
  ["twitter:card", (h) => h.twitterCard],
  ["twitter:title", (h) => norm(h.twitterTitle)],
  ["twitter:description", (h) => norm(h.twitterDescription)],
  ["focus keywords", (h) => liveKeywords(h.keywords).join(" | ")],
  ["schema type", (h) => h.articleType],
];
// Differences that are intended (reported, not failures).
const INTENDED: [string, (h: Head) => string, string][] = [
  ["og:image path", (h) => path(h.ogImage), "image now served from the CMS media library until /wp-content/uploads/ is mapped at cut-over"],
  ["author", (h) => h.authorName, "live schema exposes the WordPress login e-mail; CMS uses the editorial byline"],
];
const INTENDED_OTHER: [string, string][] = [
  ["403 URL", "/subclass-403-visa-australia/: blog post 3477 is in the CMS Trash; the URL is served by page 3582, as Google sees it (owner's decision 2026-12-06), checked by verify-pages"],
];

const diffs: Record<string, { path: string; live: string; cms: string }[]> = {};
const intended: Record<string, number> = {};
const other: string[] = [];
let checked = 0;
for (const b of baseline.posts) {
  const row = ((await db().from("seo_posts").select("id, legacy_path, title, published_at, modified_at, status").eq("wp_id", b.wpId).maybeSingle()).data ?? null) as { id: string; legacy_path: string; title: string; published_at: string; modified_at: string; status: string } | null;
  if (!row) { other.push(`${b.path}: not imported`); continue; }
  if (row.status === "trashed" && b.wpId === 3477) { intended["403 URL"] = 1; continue; }
  checked++;
  if (row.legacy_path !== b.path) other.push(`${b.path}: URL is ${row.legacy_path}`);
  if (row.status !== "published") other.push(`${b.path}: status ${row.status}`);
  if (Date.parse(row.published_at) !== Date.parse(b.published)) other.push(`${b.path}: published ${row.published_at} ≠ ${b.published}`);
  if (Date.parse(row.modified_at) !== Date.parse(b.modified)) other.push(`${b.path}: modified ${row.modified_at} ≠ ${b.modified}`);
  if (b.head.h1[0] && norm(b.head.h1[0]) !== norm(row.title)) {
    // Owner's decision (2026-12-05): this URL belongs to the blog post; the live H1 came from the Elementor page with the same slug.
    other.push(`${b.path}: H1 "${b.head.h1[0]}" ≠ title "${row.title}"`);
  }
  const out = await buildPostHead(await loadPost(row.id));
  const cms = parseLiveHead(`${out.head.html}</head>`);
  for (const [name, get] of FIELDS) {
    const live = get(b.head);
    const mine = get(cms);
    if (live !== mine) (diffs[name] ??= []).push({ path: b.path, live, cms: mine });
  }
  for (const [name, get] of INTENDED) if (get(b.head) !== get(cms)) intended[name] = (intended[name] ?? 0) + 1;
}

writeFileSync("migration/wordpress/blog-diff.json", JSON.stringify({ checkedAt: new Date().toISOString(), checked, fieldsThatDiffer: diffs, otherProblems: other, intendedDifferences: intended }, null, 2));
console.log(`Checked ${checked}/${baseline.posts.length} posts against the live baseline.\n`);
for (const [name] of FIELDS) {
  const n = diffs[name]?.length ?? 0;
  console.log(`${n === 0 ? "✓" : "✗"} ${name.padEnd(20)} ${n === 0 ? "identical" : `${n} differ, e.g. ${diffs[name][0].path}\n      live: ${diffs[name][0].live}\n      cms:  ${diffs[name][0].cms}`}`);
}
console.log(`${other.length === 0 ? "✓" : "✗"} URLs, status, dates, H1  ${other.length === 0 ? "identical" : other.slice(0, 8).join("\n      ")}`);
console.log("\nIntended differences (not failures):");
for (const [name, , why] of INTENDED) console.log(`  • ${name}: ${intended[name] ?? 0} — ${why}`);
for (const [name, why] of INTENDED_OTHER) console.log(`  • ${name}: ${intended[name] ?? 0} — ${why}`);
console.log("\nFull report: migration/wordpress/blog-diff.json");
process.exit(0);
