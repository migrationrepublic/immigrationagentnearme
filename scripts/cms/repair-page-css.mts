/**
 * Re-reads every imported WordPress page's OWN CSS and replaces only its
 * page_style block. Content, URLs, SEO fields and dates are not touched.
 *
 * Why: the importer read the cached live page, where WP Rocket's "Remove
 * Unused CSS" had folded each page's <style> blocks and the Elementor
 * stylesheets into one page-wide <style id="wpr-usedcss">. The pages were
 * imported with (almost) no CSS. ?nowprocket=1 serves the original markup.
 *
 *   pnpm tsx --conditions=react-server scripts/cms/repair-page-css.mts            (dry run)
 *   pnpm tsx --conditions=react-server scripts/cms/repair-page-css.mts --apply
 *
 * --apply writes a backup of the old CSS to migration/wordpress/backups/ first.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const APPLY = process.argv.includes("--apply");
const ONLY = process.argv.find((a) => a.startsWith("--path="))?.slice(7);
const OUT = "migration/wordpress";

const { db } = await import("../../src/modules/cms/services/db");
const { mapLimit, WP_ORIGIN } = await import("../../src/modules/cms/services/wp-import");
const { fetchRawPage, modeOf, rawPageCss, scopePageCss } = await import("./live-css.mjs");
const { liveContent } = await import("./live-dom.mjs");

type Block = { id: string; type: string; data: Record<string, unknown> };
type Row = { id: string; wp_id: number; legacy_path: string; status: string; body_json: { blocks?: Block[] } & Record<string, unknown> };
const rows: Row[] = [];
for (let from = 0; ; from += 200) {
  const { data, error } = await db().from("seo_posts").select("id, wp_id, legacy_path, status, body_json").neq("post_type", "post").not("wp_id", "is", null).range(from, from + 199);
  if (error) throw new Error(error.message);
  rows.push(...((data ?? []) as Row[]));
  if (!data || data.length < 200) break;
}
const targets = rows.filter((r) => r.legacy_path && r.body_json?.blocks?.some((b) => b.type === "page_style") && (!ONLY || r.legacy_path === ONLY));
console.log(`${targets.length} imported page(s) with a page_style block. Mode: ${APPLY ? "APPLY" : "dry run"}`);

let n = 0;
const results = await mapLimit(targets, 4, async (r) => {
  const raw = await fetchRawPage(WP_ORIGIN + r.legacy_path);
  const live = liveContent(raw.html);
  const mode = live.root ? modeOf(live.root.innerHTML) : "empty";
  await live.close();
  const extracted = raw.status === 200 ? await rawPageCss(raw.html, mode, WP_ORIGIN) : null;
  const css = extracted ? scopePageCss(extracted.css, WP_ORIGIN, extracted.pageId) + (extracted.spacing ? "\n" + extracted.spacing : "") : "";
  const spaced = !!extracted?.spacing;
  const old = String(r.body_json.blocks!.find((b) => b.type === "page_style")!.data.css ?? "");
  if (++n % 50 === 0) console.log(`  read ${n}/${targets.length}`);
  return { r, status: raw.status, mode, old, css, spaced };
});

const problems = results.filter((x) => x.status !== 200 || (x.mode !== "empty" && !x.css.trim()));
const changes = results.filter((x) => !problems.includes(x) && x.css !== x.old);
const kb = (s: number) => `${Math.round(s / 1024)} KB`;
console.log(`
  pages read         ${results.length}
  modes              ${JSON.stringify(results.reduce<Record<string, number>>((a, x) => ((a[x.mode] = (a[x.mode] ?? 0) + 1), a), {}))}
  CSS before → after ${kb(results.reduce((s, x) => s + x.old.length, 0))} → ${kb(results.reduce((s, x) => s + x.css.length, 0))}
  container spacing  ${results.filter((x) => x.spaced).length} of ${results.filter((x) => x.mode === "html").length} HTML-widget pages
  to update          ${changes.length}
  problems           ${problems.length}${problems.map((x) => `\n    ${x.r.legacy_path}: status ${x.status}, mode ${x.mode}`).join("")}`);

if (!APPLY) {
  console.log("\nDry run only. Nothing was written.");
  process.exit(0);
}

if (!changes.length) {
  console.log("\nNothing to update.");
  process.exit(0);
}
mkdirSync(`${OUT}/backups`, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(`${OUT}/backups/page-css-${stamp}.json`, JSON.stringify(changes.map((x) => ({ id: x.r.id, path: x.r.legacy_path, css: x.old })), null, 0));
let done = 0;
for (const x of changes) {
  const blocks = x.r.body_json.blocks!.map((b) => (b.type === "page_style" ? { ...b, data: { ...b.data, css: x.css } } : b));
  const { error } = await db().from("seo_posts").update({ body_json: { ...x.r.body_json, blocks } }).eq("id", x.r.id);
  if (error) {
    console.log(`  ✗ ${x.r.legacy_path}: ${error.message}`);
    continue;
  }
  await db().from("seo_audit_logs").insert({ action: "post.update", entity_type: "post", entity_id: x.r.id, before: { page_style_bytes: x.old.length }, after: { page_style_bytes: x.css.length, reason: "page CSS re-read without WP Rocket (Remove Unused CSS had stripped it at import)" } });
  done++;
}
console.log(`\nUpdated ${done}/${changes.length} page(s). Backup: ${OUT}/backups/page-css-${stamp}.json`);
process.exit(0);
