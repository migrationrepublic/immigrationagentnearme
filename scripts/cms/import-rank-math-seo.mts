/**
 * Rank Math SEO settings → CMS, exactly as stored in WordPress (CMS only; WordPress is never written to).
 *
 *   Dry run (default; changes NOTHING):
 *     pnpm tsx --conditions=react-server scripts/cms/import-rank-math-seo.mts
 *   Apply (backs up the current values first):
 *     pnpm tsx --conditions=react-server scripts/cms/import-rank-math-seo.mts --apply
 *
 * Source of truth: migration/wordpress/reference/db-source.json (the database
 * dump; identical to the WXR export for every live item). For each imported
 * post / page (matched by WordPress id) it sets what the Rank Math box holds:
 *   SEO title        rank_math_title          (empty = the title template)
 *   description      rank_math_description    (empty = automatic, %excerpt%)
 *   focus keywords   rank_math_focus_keyword  (first 5, as the Rank Math editor shows)
 *   robots           rank_math_robots         (absent = site default index, follow)
 *   canonical        rank_math_canonical_url  (absent = self)
 *   pillar content   rank_math_pillar_content
 *   primary category rank_math_primary_category (when the post has that category)
 *   social           rank_math_facebook_* / rank_math_twitter_* (absent = use the SEO values)
 *   snapshot         score = rank_math_seo_score; autoDescription = what WordPress prints
 *
 * /subclass-403-visa-australia/ (owner's decision 2026-12-06): served by WordPress
 * page 3582, as Google sees it; blog post 3477 (same URL) is in the CMS Trash and skipped.
 *
 * Guard: the <head> the CMS will print is rebuilt in memory with the new values
 * and compared with the live baseline (title, description, canonical, robots,
 * OG/Twitter, keywords). An item whose output would change is NOT written.
 * Only intended difference: keywords beyond the first 5 (owner's decision).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const APPLY = process.argv.includes("--apply");
const OUT = "migration/wordpress";
const REF = `${OUT}/reference`;
if (!existsSync(`${REF}/db-source.json`)) throw new Error(`${REF}/db-source.json is missing: run scripts/cms/wp-source-db.py first.`);

type Head = { title: string; description: string; canonical: string; robots: string; ogTitle: string; ogDescription: string; twitterTitle: string; twitterDescription: string; keywords: string[] };
type Base = { wpId: number; path: string; head: Head };
const baselines: Base[] = [];
let source = "";
for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const) {
  const j = JSON.parse(readFileSync(`${OUT}/${file}`, "utf8"));
  source ||= j.source;
  baselines.push(...(j[key] as Base[]));
}
process.env.NEXT_PUBLIC_SITE_URL = source; // render for the final domain, like the verify scripts

const { db } = await import("../../src/modules/cms/services/db");
const { loadPost, rowToPayload, scoreContextFor } = await import("../../src/modules/cms/services/post-data");
const { buildPostHead } = await import("../../src/modules/cms/services/seo-head");
const { getGeneralSettings } = await import("../../src/modules/cms/services/settings");
const { refreshAnalysis } = await import("../../src/modules/cms/services/scoring-store");
const { parseLiveHead, liveKeywords } = await import("../../src/modules/cms/services/wp-import");
const { textHash } = await import("../../src/modules/cms/services/crypto");
const { computeView } = await import("../../src/modules/cms/core/post-view");
const { renderBlocksToHtml } = await import("../../src/modules/cms/core/blocks");
const { contentFingerprint, seoFingerprint } = await import("../../src/modules/cms/core/rank-math");
const { MAX_FOCUS_KEYWORDS } = await import("../../src/modules/cms/core/keywords");
const { decodeEntities } = await import("../../src/modules/cms/core/text");

type Meta = Record<string, string[]>;
const src = JSON.parse(readFileSync(`${REF}/db-source.json`, "utf8")) as { posts: Record<string, { post_type: string; post_status: string; post_name: string; post_title: string }>; meta: Record<string, Meta>; options: Record<string, string> };
const one = (m: Meta, k: string) => m[k]?.[0] ?? "";
const BLOGNAME = src.options.blogname ?? "";
if (!BLOGNAME) throw new Error("blogname is missing from db-source.json options.");

/** PHP serialize() of a flat array of strings, e.g. a:1:{i:0;s:5:"index";}. */
const phpStrings = (s: string) => [...s.matchAll(/s:\d+:"([^"]*)"/g)].map((x) => x[1]);

// Another WordPress item's Rank Math values for a CMS item (wpId → wpId). Used on
// 2026-12-06 for 3477 → 3582 until page 3582 itself took the 403 URL (owner's decision).
const URL_OWNER_OVERRIDE: Record<number, number> = {};

// --apply needs the migration (adds seo_post_seo.rank_math); the dry run works without it.
{
  const { error } = await db().from("seo_post_seo").select("rank_math").limit(1);
  const msg = `seo_post_seo.rank_math is missing: apply supabase/migrations/20261206000000_seo_rank_math_snapshot.sql in Supabase first.`;
  if (error && APPLY) throw new Error(`${msg} (${error.message})`);
  if (error) console.log(`⚠ ${msg} (dry run continues)\n`);
}

const settings = await getGeneralSettings();
const categoryByWp = new Map((((await db().from("seo_categories").select("id, wp_id").not("wp_id", "is", null)).data ?? []) as { id: string; wp_id: number }[]).map((c) => [String(c.wp_id), c.id]));

const norm = (s: string) => (s ?? "").replace(/\s+/g, " ").trim();
const robotsSet = (s: string) => norm(s).toLowerCase().split(/\s*,\s*/).filter(Boolean).sort().join(", ");
const HEAD: [string, (h: Head) => string][] = [
  ["title", (h) => norm(h.title)],
  ["description", (h) => norm(h.description)],
  ["canonical", (h) => h.canonical],
  ["robots", (h) => robotsSet(h.robots)],
  ["og:title", (h) => norm(h.ogTitle)],
  ["og:description", (h) => norm(h.ogDescription)],
  ["twitter:title", (h) => norm(h.twitterTitle)],
  ["twitter:description", (h) => norm(h.twitterDescription)],
  ["focus keywords", (h) => liveKeywords(h.keywords).slice(0, MAX_FOCUS_KEYWORDS).join(" | ")],
];

const counts: Record<string, number> = {};
const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
const refused: string[] = [];
const notImported: string[] = [];
const backup: unknown[] = [];
const plan: { postId: string; path: string; seo: Record<string, unknown>; social: Record<string, unknown>; primaryCategoryId: string | null | undefined; changes: string[]; before: Record<string, unknown>; after: Record<string, unknown> }[] = [];

const seen = new Set<number>();
for (const b of baselines) {
  if (seen.has(b.wpId)) continue;
  seen.add(b.wpId);
  const found = (await db().from("seo_posts").select("id, status").eq("wp_id", b.wpId).maybeSingle()).data as { id: string; status: string } | null;
  if (!found || found.status === "trashed") {
    notImported.push(`${b.path} (WordPress ${src.posts[String(b.wpId)]?.post_type ?? "?"} ${b.wpId}${found ? ", in the CMS Trash" : ""})`);
    continue;
  }
  const row = await loadPost(found.id);
  const before = rowToPayload(row);
  const rmId = URL_OWNER_OVERRIDE[b.wpId] ?? b.wpId;
  const m = src.meta[String(rmId)] ?? {};

  // ── what the Rank Math box holds in WordPress ──
  const keywords = liveKeywords(one(m, "rank_math_focus_keyword")).slice(0, MAX_FOCUS_KEYWORDS);
  // Rank Math's %sitename% is the WordPress site title (blogname); the CMS's
  // site name is the brand ("Migration Republic", og:site_name), so a saved
  // title gets the WordPress site title written out, like the CMS title template.
  let seoTitleRaw = one(m, "rank_math_title").replace(/%sitename%/g, BLOGNAME);
  if (!seoTitleRaw) {
    // Rank Math's %title% is the raw WordPress title (e.g. a straight '), while
    // the page heading is the formatted one (’). When they differ, or another
    // post owns the URL, the title field keeps the template with WordPress's
    // raw title so the printed <title> stays exactly the same.
    const wpTitle = decodeEntities(src.posts[String(rmId)]?.post_title ?? "").trim();
    const same = (a: string, c: string) => a.replace(/\s+/g, " ").trim() === c.replace(/\s+/g, " ").trim(); // titles print whitespace-collapsed
    if (wpTitle && (rmId !== b.wpId || !same(wpTitle, before.title))) seoTitleRaw = settings.titleTemplate.replace(/%title%/g, wpTitle);
  }
  const metaDescriptionRaw = rmId !== b.wpId ? "" : one(m, "rank_math_description");
  const robots = phpStrings(one(m, "rank_math_robots"));
  const robotsIndex = robots.length ? !robots.includes("noindex") : true;
  const robotsFollow = robots.length ? !robots.includes("nofollow") : true;
  const canonicalUrl = one(m, "rank_math_canonical_url");
  const isCornerstone = one(m, "rank_math_pillar_content") === "on";
  const fbTitle = one(m, "rank_math_facebook_title");
  const fbDesc = one(m, "rank_math_facebook_description");
  const twTitle = one(m, "rank_math_twitter_title");
  const twDesc = one(m, "rank_math_twitter_description");
  const useSeoValues = !(fbTitle || fbDesc || twTitle || twDesc);
  const primaryWp = one(m, "rank_math_primary_category");
  const primaryCategoryId = primaryWp && rmId === b.wpId && categoryByWp.has(primaryWp) && before.categoryIds.includes(categoryByWp.get(primaryWp)!) ? categoryByWp.get(primaryWp)! : undefined;
  const scoreRaw = one(m, "rank_math_seo_score");
  const score = scoreRaw !== "" && Number.isFinite(Number(scoreRaw)) ? Math.max(0, Math.min(100, Math.round(Number(scoreRaw)))) : null;

  const after = {
    ...before,
    focusKeyword: keywords[0] ?? "",
    additionalKeywords: keywords.slice(1),
    seoTitleRaw,
    metaDescriptionRaw,
    canonicalUrl,
    robotsIndex,
    robotsFollow,
    sitemapInclude: robotsIndex,
    isCornerstone,
    useSeoValues,
    ogTitle: useSeoValues ? "" : fbTitle,
    ogDescription: useSeoValues ? "" : fbDesc,
    twitterTitle: useSeoValues ? "" : twTitle,
    twitterDescription: useSeoValues ? "" : twDesc,
    primaryCategoryId: primaryCategoryId ?? before.primaryCategoryId,
  };
  const bodyHtml = renderBlocksToHtml(after.bodyJson.blocks).html;
  after.rankMath = {
    score,
    // Only used while no description is saved: what WordPress prints for it today.
    autoDescription: metaDescriptionRaw ? "" : decodeEntities(b.head.description).trim(),
    contentHash: contentFingerprint(bodyHtml),
    primaryKeyword: after.focusKeyword,
    seoHash: seoFingerprint(after),
  };

  const view = computeView(after, await scoreContextFor(row, after, settings));
  const seo = {
    focus_keyword: after.focusKeyword || null,
    additional_keywords: after.additionalKeywords,
    seo_title_raw: after.seoTitleRaw || null,
    seo_title_effective: view.seoTitle,
    seo_title_hash: view.seoTitle ? textHash(view.seoTitle) : null,
    meta_description_raw: after.metaDescriptionRaw || null,
    meta_description_effective: view.metaDescription || null,
    meta_description_hash: view.metaDescription ? textHash(view.metaDescription) : null,
    canonical_url: after.canonicalUrl || null,
    robots_index: after.robotsIndex,
    robots_follow: after.robotsFollow,
    sitemap_include: after.robotsIndex ? after.sitemapInclude : false,
    is_cornerstone: after.isCornerstone,
    rank_math: after.rankMath,
  };
  const social = { use_seo_values: after.useSeoValues, og_title: after.ogTitle || null, og_description: after.ogDescription || null, twitter_title: after.twitterTitle || null, twitter_description: after.twitterDescription || null };

  // ── guard: the printed head must stay what Google sees ──
  const simulated = { ...row, primary_category_id: after.primaryCategoryId, seo: { ...(row.seo ?? {}), ...seo }, social: { ...(row.social ?? {}), ...social } };
  const out = await buildPostHead(simulated, settings);
  const cmsHead = parseLiveHead(`${out.head.html}</head>`) as unknown as Head;
  const diffs = HEAD.filter(([, get]) => get(b.head) !== get(cmsHead)).map(([n, get]) => `${n}\n      live: ${get(b.head)}\n      cms:  ${get(cmsHead)}`);
  if (diffs.length) {
    refused.push(`${b.path}: ${diffs.join("\n    ")}`);
    continue;
  }

  const changes: string[] = [];
  const kwBefore = [before.focusKeyword, ...before.additionalKeywords].filter(Boolean);
  if (JSON.stringify(kwBefore) !== JSON.stringify(keywords)) changes.push("keywords");
  if (before.seoTitleRaw !== after.seoTitleRaw) changes.push("SEO title field");
  if (before.metaDescriptionRaw !== after.metaDescriptionRaw) changes.push("description field");
  if (before.canonicalUrl !== after.canonicalUrl) changes.push("canonical");
  if (before.robotsIndex !== after.robotsIndex || before.robotsFollow !== after.robotsFollow) changes.push("robots");
  if (before.isCornerstone !== after.isCornerstone) changes.push("pillar content");
  if (before.useSeoValues !== after.useSeoValues || before.ogTitle !== after.ogTitle || before.ogDescription !== after.ogDescription || before.twitterTitle !== after.twitterTitle || before.twitterDescription !== after.twitterDescription) changes.push("social");
  if (primaryCategoryId !== undefined && primaryCategoryId !== before.primaryCategoryId) changes.push("primary category");
  if (JSON.stringify(before.rankMath) !== JSON.stringify(after.rankMath)) changes.push("Rank Math score/snapshot");
  for (const c of changes) bump(c);
  bump(changes.length ? "items to update" : "items already exact");
  if (rmId !== b.wpId) bump(`URL owner override (${b.path})`);

  backup.push({ postId: row.id, wpId: b.wpId, path: b.path, primary_category_id: row.primary_category_id, seo: row.seo, social: row.social });
  const pick = (x: typeof before) => ({ seoTitleRaw: x.seoTitleRaw, metaDescriptionRaw: x.metaDescriptionRaw, keywords: [x.focusKeyword, ...x.additionalKeywords].filter(Boolean), robots: [x.robotsIndex ? "index" : "noindex", x.robotsFollow ? "follow" : "nofollow"], canonicalUrl: x.canonicalUrl, isCornerstone: x.isCornerstone, primaryCategoryId: x.primaryCategoryId, score: x.rankMath?.score ?? null });
  if (changes.length) plan.push({ postId: row.id, path: b.path, seo, social, primaryCategoryId, changes, before: pick(before), after: pick(after) });
}

console.log(`Rank Math SEO import  |  mode: ${APPLY ? "APPLY" : "dry run (no database changes)"}`);
console.log(`Baseline items: ${seen.size}  |  in the CMS: ${seen.size - notImported.length}  |  not in the CMS: ${notImported.length}${notImported.length ? "\n  " + notImported.join("\n  ") : ""}`);
console.log(counts);
if (refused.length) console.log(`\n✗ Not changed: the printed head would differ from the live site (${refused.length}):\n  ${refused.join("\n  ")}`);
const sample = plan.slice(0, 5).map((p) => `${p.path}: ${p.changes.join(", ")}`);
if (sample.length) console.log(`\nExamples:\n  ${sample.join("\n  ")}`);

writeFileSync(`${OUT}/rank-math-import-plan.json`, JSON.stringify({ at: new Date().toISOString(), mode: APPLY ? "apply" : "dry-run", counts, refused, notImported, items: plan.map(({ path, changes, before, after }) => ({ path, changes, before, after })) }, null, 2));
console.log(`Per-item plan: ${OUT}/rank-math-import-plan.json`);

if (!APPLY) {
  console.log("\nDry run only. Nothing was written. Re-run with --apply to write the changes above.");
  process.exit(0);
}

mkdirSync(`${OUT}/backups`, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupFile = `${OUT}/backups/rank-math-seo-before-${stamp}.json`;
writeFileSync(backupFile, JSON.stringify({ takenAt: new Date().toISOString(), items: backup }, null, 2));
console.log(`\nBackup of the current values: ${backupFile}`);

let done = 0;
for (const p of plan) {
  const s = await db().from("seo_post_seo").update(p.seo).eq("post_id", p.postId);
  if (s.error) throw new Error(`${p.path}: ${s.error.message} (stopped; earlier items are written, backup: ${backupFile})`);
  const so = await db().from("seo_post_social").update(p.social).eq("post_id", p.postId);
  if (so.error) throw new Error(`${p.path}: ${so.error.message} (stopped; backup: ${backupFile})`);
  if (p.primaryCategoryId !== undefined) {
    const pc = await db().from("seo_posts").update({ primary_category_id: p.primaryCategoryId }).eq("id", p.postId);
    if (pc.error) throw new Error(`${p.path}: ${pc.error.message} (stopped; backup: ${backupFile})`);
  }
  await refreshAnalysis(p.postId);
  done++;
  if (done % 50 === 0) console.log(`  ${done}/${plan.length}`);
}
console.log(`Written: ${done} item(s). Run scripts/cms/verify-rank-math-seo.mts and the verify-blog / verify-pages checks next.`);
process.exit(0);
