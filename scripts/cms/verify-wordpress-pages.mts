/**
 * Zero-diff check for imported PAGES against migration/wordpress/pages-baseline.json
 * (what Google sees on the live WordPress site). Read-only.
 *
 *   pnpm cms:verify-pages            (all imported pages)
 *   pnpm cms:verify-pages --type=occupation
 *
 * Compares the <head> (title, description, canonical, robots, OG/Twitter,
 * keywords, schema types) and the CONTENT the CMS will render: H1 and every
 * H2–H4, the full text word for word, links, and images with their alt text.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Window } from "happy-dom";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const baseline = JSON.parse(readFileSync("migration/wordpress/pages-baseline.json", "utf8"));
process.env.NEXT_PUBLIC_SITE_URL = baseline.source; // render for the final domain
const TYPE = process.argv.find((a) => a.startsWith("--type="))?.split("=")[1];

const { db } = await import("../../src/modules/cms/services/db");
const { loadPost } = await import("../../src/modules/cms/services/post-data");
const { buildPostHead } = await import("../../src/modules/cms/services/seo-head");
const { parseLiveHead, liveKeywords } = await import("../../src/modules/cms/services/wp-import");

const { renderExact } = await import("../../src/modules/cms/core/templates");
const { optimizeTemplateHtml } = await import("../../src/modules/cms/core/template-optimize");

const norm = (s: string) => (s ?? "").replace(/\s+/g, " ").trim();
const robotsSet = (s: string) => norm(s).toLowerCase().split(/\s*,\s*/).filter(Boolean).sort().join(", ");
type Head = ReturnType<typeof parseLiveHead>;
const HEAD: [string, (h: Head) => string][] = [
  ["title", (h) => norm(h.title)],
  ["description", (h) => norm(h.description)],
  ["canonical", (h) => h.canonical],
  ["robots", (h) => robotsSet(h.robots)],
  ["og:title", (h) => norm(h.ogTitle)],
  ["og:description", (h) => norm(h.ogDescription)],
  ["twitter:title", (h) => norm(h.twitterTitle)],
  ["twitter:description", (h) => norm(h.twitterDescription)],
  ["focus keywords", (h) => liveKeywords(h.keywords).join(" | ")],
  // "Person" is the WordPress login e-mail published as author: intentionally not copied (editorial byline).
  ["schema types", (h) => h.schemaTypes.filter((t) => t !== "Person").join(", ")],
];

const win = new Window({ settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true } });
function contentOf(html: string) {
  const div = win.document.createElement("div");
  div.innerHTML = html;
  div.querySelectorAll("style, script, noscript").forEach((n) => n.remove());
  return {
    headings: [...div.querySelectorAll("h1, h2, h3, h4")].map((h) => `${h.tagName.toLowerCase()}: ${norm(h.textContent ?? "")}`),
    text: norm(div.textContent ?? ""),
    links: [...new Set([...div.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") as string))].sort(),
    images: [...div.querySelectorAll("img")].map((i) => `${i.getAttribute("src")} | ${i.getAttribute("alt") ?? ""}`),
  };
}
function firstDiff(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `…${a.slice(Math.max(0, i - 40), i + 60)}…  ≠  …${b.slice(Math.max(0, i - 40), i + 60)}…`;
}

const diffs: Record<string, { path: string; detail: string }[]> = {};
const add = (k: string, path: string, detail: string) => (diffs[k] ??= []).push({ path, detail });
let checked = 0;
for (const b of baseline.pages) {
  const row = (await db().from("seo_posts").select("id, post_type, legacy_path, status, published_at, modified_at").eq("wp_id", b.wpId).maybeSingle()).data as { id: string; post_type: string; legacy_path: string; status: string; published_at: string; modified_at: string } | null;
  if (!row || (TYPE && row.post_type !== TYPE)) continue;
  checked++;
  if (row.legacy_path !== b.path) add("URL", b.path, `CMS URL ${row.legacy_path}`);
  if (row.status !== "published") add("status", b.path, row.status);
  if (Date.parse(row.published_at) !== Date.parse(b.published) || Date.parse(row.modified_at) !== Date.parse(b.modified)) add("dates", b.path, `${row.published_at} / ${row.modified_at}`);

  const post = await loadPost(row.id);
  const out = await buildPostHead(post);
  const cmsHead = parseLiveHead(`${out.head.html}</head>`);
  // The live schema types come from the whole page (Rank Math + in-page scripts): compare as sets.
  for (const [name, get] of HEAD) if (get(b.head) !== get(cmsHead)) add(name, b.path, `live: ${get(b.head)}\n        cms:  ${get(cmsHead)}`);

  const blocks = post.body_json.blocks;
  const html = optimizeTemplateHtml(renderExact(blocks));
  const mine = contentOf(html);
  const live = b.content;
  if (mine.headings.join("\n") !== live.headings.join("\n")) {
    const i = mine.headings.findIndex((h: string, k: number) => h !== live.headings[k]);
    add("headings", b.path, `#${i + 1} live "${live.headings[i] ?? "(none)"}" cms "${mine.headings[i] ?? "(none)"}" (live ${live.headings.length}, cms ${mine.headings.length})`);
  }
  if (mine.text !== live.text) add("body text", b.path, `${live.text.split(" ").length} vs ${mine.text.split(" ").length} words: ${firstDiff(live.text, mine.text)}`);
  if (mine.links.join("\n") !== live.links.join("\n")) {
    const missing = live.links.filter((l: string) => !mine.links.includes(l));
    const extra = mine.links.filter((l: string) => !live.links.includes(l));
    add("links", b.path, `missing ${JSON.stringify(missing.slice(0, 3))} extra ${JSON.stringify(extra.slice(0, 3))}`);
  }
  const liveImgs = live.images.map((i: { src: string; alt: string }) => `${i.src} | ${i.alt}`);
  if (mine.images.join("\n") !== liveImgs.join("\n")) add("images + alt", b.path, `live ${JSON.stringify(liveImgs.slice(0, 2))} cms ${JSON.stringify(mine.images.slice(0, 2))}`);
}
await win.happyDOM.close();

writeFileSync(`migration/wordpress/pages-diff${TYPE ? "-" + TYPE : ""}.json`, JSON.stringify({ checkedAt: new Date().toISOString(), checked, differences: diffs }, null, 2));
console.log(`Checked ${checked} imported page(s)${TYPE ? ` of type ${TYPE}` : ""} against the live baseline.\n`);
for (const k of ["URL", "status", "dates", ...HEAD.map(([n]) => n), "headings", "body text", "links", "images + alt"]) {
  const list = diffs[k] ?? [];
  console.log(`${list.length ? "✗" : "✓"} ${k.padEnd(20)} ${list.length ? `${list.length} differ — e.g. ${list[0].path}\n        ${list[0].detail}` : "identical"}`);
}
console.log(`\nFull report: migration/wordpress/pages-diff${TYPE ? "-" + TYPE : ""}.json`);
process.exit(0);
