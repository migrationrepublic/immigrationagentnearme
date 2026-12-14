/**
 * Baseline of every published WordPress page AS GOOGLE SEES IT (read-only):
 * head (title, description, canonical, robots, OG/Twitter, schema), and the
 * main content region: H1, H2–H4 outline, full text (+ hash), links, images.
 * Evidence for the zero-diff gate of the page import.
 *
 *   pnpm cms:baseline-pages        → migration/wordpress/pages-baseline.json
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { liveContent, unLazy } from "./live-dom.mjs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const { parseLiveHead, mapLimit, WP_ORIGIN } = await import("../../src/modules/cms/services/wp-import");

type Page = { id: number; slug: string; link: string; title: { rendered: string }; modified_gmt: string; date_gmt: string; parent: number; menu_order: number; template: string };
const pages: Page[] = [];
for (let p = 1; ; p++) {
  const r = await fetch(`${WP_ORIGIN}/wp-json/wp/v2/pages?per_page=100&page=${p}&status=publish&_fields=id,slug,link,title,modified_gmt,date_gmt,parent,menu_order,template`);
  if (!r.ok) break;
  const d = (await r.json()) as Page[];
  if (!d.length) break;
  pages.push(...d);
}
console.log(`Pages: ${pages.length}. Reading each live page…`);

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
let done = 0;
const rows = await mapLimit(pages, 4, async (pg) => {
  const res = await fetch(pg.link, { redirect: "manual", headers: { "User-Agent": "MigrationRepublic-CMS-Baseline/1.0" } });
  const html = res.status === 200 ? await res.text() : "";
  const head = parseLiveHead(html, res.status);
  const live = liveContent(html);
  if (live.root) unLazy(live.root);
  const main = live.root as unknown as HTMLElement | null;
  main?.querySelectorAll("style, script, noscript").forEach((n) => n.remove());
  const text = norm(main?.textContent ?? "");
  const headings = main ? [...main.querySelectorAll("h1, h2, h3, h4")].map((h) => `${h.tagName.toLowerCase()}: ${norm(h.textContent ?? "")}`) : [];
  const links = main ? [...new Set([...main.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") as string))].sort() : [];
  const images = main ? [...main.querySelectorAll("img")].map((i) => ({ src: i.getAttribute("src") ?? "", alt: i.getAttribute("alt") ?? "" })) : [];
  await live.close();
  if (++done % 50 === 0) console.log(`  ${done}/${pages.length}`);
  return {
    wpId: pg.id, url: pg.link, path: new URL(pg.link).pathname, slug: pg.slug, title: pg.title.rendered, template: pg.template, parent: pg.parent, menuOrder: pg.menu_order,
    published: pg.date_gmt + "Z", modified: pg.modified_gmt + "Z",
    // Pages without Elementor content show only the theme's title H1: record that (what Google sees).
    head, content: main ? { found: true, headings, words: text ? text.split(" ").length : 0, textHash: createHash("sha256").update(text).digest("hex").slice(0, 16), text, links, images }
      : { found: false, themeTitleOnly: true, headings: head.h1.map((h) => `h1: ${h}`), words: head.h1.join(" ").split(" ").filter(Boolean).length, textHash: createHash("sha256").update(head.h1.join(" ")).digest("hex").slice(0, 16), text: head.h1.join(" "), links: [], images: [] },
  };
});
mkdirSync("migration/wordpress", { recursive: true });
writeFileSync("migration/wordpress/pages-baseline.json", JSON.stringify({ takenAt: new Date().toISOString(), source: WP_ORIGIN, pages: rows }, null, 1));
const bad = rows.filter((r) => r.head.status !== 200);
console.log(`\nBaseline saved: migration/wordpress/pages-baseline.json`);
console.log(`  answering 200: ${rows.length - bad.length}/${rows.length}${bad.length ? "  ⚠ " + bad.map((b) => `${b.path} (${b.head.status})`).join(", ") : ""}`);
console.log(`  main content found: ${rows.filter((r) => r.content.found).length}  |  pages with exactly one H1: ${rows.filter((r) => r.head.h1.length === 1).length}  |  no H1: ${rows.filter((r) => !r.head.h1.length).length}  |  >1 H1: ${rows.filter((r) => r.head.h1.length > 1).length}`);
console.log(`  noindex: ${rows.filter((r) => /noindex/i.test(r.head.robots)).length}  |  canonical elsewhere: ${rows.filter((r) => r.head.canonical && new URL(r.head.canonical).pathname !== r.path).length}  |  with focus keywords: ${rows.filter((r) => r.head.keywords.length).length}`);
console.log(`  schema types seen: ${[...new Set(rows.flatMap((r) => r.head.schemaTypes))].join(", ")}`);
process.exit(0);
