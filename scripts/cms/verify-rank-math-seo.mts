/**
 * Read-only: the Rank Math settings STORED in the CMS (what the editor's Rank
 * Math box shows) against BOTH WordPress sources, the database dump and the WXR
 * export (migration/wordpress/reference/*.json). Written independently of the
 * import script, so it checks that script too.
 *
 *   pnpm tsx --conditions=react-server scripts/cms/verify-rank-math-seo.mts
 *
 * Intended differences (owner's decisions 2026-12-06), reported separately:
 *   keywords      only the first 5 are kept (the Rank Math editor shows 5)
 *   title field   the template with WordPress's raw title, where Rank Math's
 *                 %title% (raw, e.g. ') differs from the page heading (’)
 *   403 URL       /subclass-403-visa-australia/ is page 3582; blog post 3477 is in the Trash
 * The printed output is checked by verify-wordpress-blog / -pages.
 */
import { readFileSync, writeFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const { db } = await import("../../src/modules/cms/services/db");
const { decodeEntities } = await import("../../src/modules/cms/core/text");

const OUT = "migration/wordpress";
const REF = `${OUT}/reference`;
type Meta = Record<string, string[]>;
const dbSrc = JSON.parse(readFileSync(`${REF}/db-source.json`, "utf8")) as { posts: Record<string, { post_title: string }>; meta: Record<string, Meta>; options: Record<string, string> };
const wxr = (JSON.parse(readFileSync(`${REF}/wxr-source.json`, "utf8")) as { items: Record<string, { title: string; meta: Meta }> }).items;
const BLOGNAME = dbSrc.options.blogname;
const URL_OWNER_OVERRIDE: Record<number, number> = {}; // see import-rank-math-seo.mts

const ids: { wpId: number; path: string }[] = [];
for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const)
  for (const b of JSON.parse(readFileSync(`${OUT}/${file}`, "utf8"))[key] as { wpId: number; path: string }[]) if (!ids.some((x) => x.wpId === b.wpId)) ids.push(b);

const cats = new Map((((await db().from("seo_categories").select("id, wp_id").not("wp_id", "is", null)).data ?? []) as { id: string; wp_id: number }[]).map((c) => [c.id, String(c.wp_id)]));
const { getGeneralSettings } = await import("../../src/modules/cms/services/settings");
const titleTemplate = (await getGeneralSettings()).titleTemplate;

const kw = (raw: string) => raw.split(",").map((k) => decodeEntities(k).trim()).filter(Boolean);
const robotsOf = (raw: string) => [...raw.matchAll(/s:\d+:"([^"]*)"/g)].map((x) => x[1]);
const one = (m: Meta, k: string) => m[k]?.[0] ?? "";

const problems: Record<string, string[]> = {};
const intended: Record<string, string[]> = {};
const add = (bag: Record<string, string[]>, k: string, v: string) => (bag[k] ??= []).push(v);
let checked = 0;
let sourcesAgree = 0;

for (const { wpId, path } of ids) {
  const post = (await db().from("seo_posts").select("id, status, title, primary_category_id, seo:seo_post_seo(*), social:seo_post_social(*), categories:seo_post_categories(category_id)").eq("wp_id", wpId).maybeSingle()).data as unknown as {
    id: string; status: string; title: string; primary_category_id: string | null; seo: Record<string, any> | null; social: Record<string, any> | null; categories: { category_id: string }[];
  } | null;
  if (!post || post.status === "trashed") continue;
  checked++;
  const rmId = String(URL_OWNER_OVERRIDE[wpId] ?? wpId);
  if (rmId !== String(wpId)) add(intended, "403 URL owner (page values)", path);
  const fromDb = dbSrc.meta[rmId] ?? {};
  const fromWxr = wxr[rmId]?.meta ?? {};
  const KEYS = ["rank_math_title", "rank_math_description", "rank_math_focus_keyword", "rank_math_robots", "rank_math_canonical_url", "rank_math_pillar_content", "rank_math_primary_category", "rank_math_seo_score", "rank_math_facebook_title", "rank_math_facebook_description", "rank_math_twitter_title", "rank_math_twitter_description"];
  const disagree = KEYS.filter((k) => one(fromDb, k) !== one(fromWxr, k));
  if (disagree.length) add(problems, "database vs WXR", `${path}: ${disagree.join(", ")}`);
  else sourcesAgree++;
  const m = fromDb;
  const seo = post.seo ?? {};
  const social = post.social ?? {};

  // focus keywords
  const want = kw(one(m, "rank_math_focus_keyword"));
  const have = [seo.focus_keyword, ...(seo.additional_keywords ?? [])].filter(Boolean);
  if (JSON.stringify(have) !== JSON.stringify(want.slice(0, 5))) add(problems, "focus keywords", `${path}: cms ${JSON.stringify(have)} wp ${JSON.stringify(want)}`);
  else if (want.length > 5) add(intended, "keywords beyond the first 5 not kept", `${path} (${want.length} in WordPress)`);

  // SEO title field
  const wpTitleField = one(m, "rank_math_title").replace(/%sitename%/g, BLOGNAME);
  const cmsTitleField = seo.seo_title_raw ?? "";
  const rawTitle = decodeEntities(dbSrc.posts[rmId]?.post_title ?? "").trim();
  if (cmsTitleField !== wpTitleField) {
    if (!wpTitleField && cmsTitleField === titleTemplate.replace(/%title%/g, rawTitle)) add(intended, "title field = template with WordPress's raw title", `${path}: ${JSON.stringify(rawTitle)} (heading: ${JSON.stringify(post.title)})`);
    else add(problems, "SEO title field", `${path}: cms ${JSON.stringify(cmsTitleField)} wp ${JSON.stringify(one(m, "rank_math_title"))}`);
  }

  // description field
  const wpDesc = rmId !== String(wpId) ? "" : one(m, "rank_math_description");
  if ((seo.meta_description_raw ?? "") !== wpDesc) add(problems, "description field", `${path}: cms ${JSON.stringify((seo.meta_description_raw ?? "").slice(0, 80))} wp ${JSON.stringify(wpDesc.slice(0, 80))}`);

  // robots / canonical / pillar
  const robots = robotsOf(one(m, "rank_math_robots"));
  const idx = robots.length ? !robots.includes("noindex") : true;
  const fol = robots.length ? !robots.includes("nofollow") : true;
  if (seo.robots_index !== idx || seo.robots_follow !== fol) add(problems, "robots", `${path}: cms ${seo.robots_index}/${seo.robots_follow} wp ${JSON.stringify(robots)}`);
  if ((seo.canonical_url ?? "") !== one(m, "rank_math_canonical_url")) add(problems, "canonical", `${path}: cms ${seo.canonical_url} wp ${one(m, "rank_math_canonical_url")}`);
  if (!!seo.is_cornerstone !== (one(m, "rank_math_pillar_content") === "on")) add(problems, "pillar content", path);

  // social
  const fb = [one(m, "rank_math_facebook_title"), one(m, "rank_math_facebook_description"), one(m, "rank_math_twitter_title"), one(m, "rank_math_twitter_description")];
  const cmsSocial = social.use_seo_values ? ["", "", "", ""] : [social.og_title ?? "", social.og_description ?? "", social.twitter_title ?? "", social.twitter_description ?? ""];
  if (JSON.stringify(fb) !== JSON.stringify(cmsSocial)) add(problems, "social", `${path}: cms ${JSON.stringify(cmsSocial)} wp ${JSON.stringify(fb)}`);

  // primary category (only when WordPress names one the post has)
  const wpPrimary = rmId === String(wpId) ? one(m, "rank_math_primary_category") : "";
  if (wpPrimary && post.categories.some((c) => cats.get(c.category_id) === wpPrimary) && cats.get(post.primary_category_id ?? "") !== wpPrimary)
    add(problems, "primary category", `${path}: cms ${cats.get(post.primary_category_id ?? "")} wp ${wpPrimary}`);

  // score (Rank Math snapshot)
  const wpScore = one(m, "rank_math_seo_score");
  const cmsScore = seo.rank_math?.score;
  if (seo.rank_math === undefined) add(problems, "Rank Math score", `${path}: column rank_math missing (apply migration 20261206000000)`);
  else if (String(cmsScore ?? "") !== wpScore) add(problems, "Rank Math score", `${path}: cms ${cmsScore} wp ${wpScore}`);
}

const total = (bag: Record<string, string[]>) => Object.values(bag).reduce((n, l) => n + l.length, 0);
writeFileSync(`${OUT}/rank-math-verify.json`, JSON.stringify({ checkedAt: new Date().toISOString(), checked, sourcesAgree, problems, intended }, null, 2));
console.log(`Checked ${checked} CMS item(s) against the WordPress database dump and WXR export (sources agree on ${sourcesAgree}).\n`);
for (const k of ["database vs WXR", "focus keywords", "SEO title field", "description field", "robots", "canonical", "pillar content", "social", "primary category", "Rank Math score"]) {
  const l = problems[k] ?? [];
  console.log(`${l.length ? "✗" : "✓"} ${k.padEnd(20)} ${l.length ? `${l.length} differ — e.g. ${l[0]}` : "identical"}`);
}
console.log(`\nIntended (owner's decisions):`);
for (const [k, l] of Object.entries(intended)) console.log(`  ${k}: ${l.length}`);
console.log(`\n${total(problems) ? `✗ ${total(problems)} unexpected difference(s)` : "✓ No unexpected differences"}. Full report: ${OUT}/rank-math-verify.json`);
process.exit(0);
