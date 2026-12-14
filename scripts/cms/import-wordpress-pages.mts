/**
 * WordPress → CMS page import in EXACT mode (Migration Republic).
 *
 *   Dry run (reads only; writes migration/wordpress/page-types.json):
 *     pnpm cms:import-pages --group=occupation
 *   Import one group:
 *     pnpm cms:import-pages --group=occupation --apply
 *
 * Groups: occupation | subclass | story | appeal | pending | all
 * Each page is taken from the LIVE rendered page (what Google sees, after the
 * WordPress snippets ran): the Elementor HTML-widget content verbatim, the
 * page's own CSS (scoped to the page) and the schema written inside it.
 * Pages built with other Elementor widgets, empty pages and site pages are
 * "pending" and are never imported by this script until their type is decided.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { liveContent, htmlWidgetContainers, unLazy } from "./live-dom.mjs";
import { fetchRawPage, rawPageCss, scopePageCss, fontsSeen } from "./live-css.mjs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const GROUP = arg("group") ?? "occupation";
const APPLY = process.argv.includes("--apply");
const OUT = "migration/wordpress";

/*
 * --sync-schema-image (after migration 20261205000000): for already-imported pages
 * whose live page had no schema ImageObject, set schema_image = 'none'.
 */
if (process.argv.includes("--sync-schema-image")) {
  const { db } = await import("../../src/modules/cms/services/db");
  const base = JSON.parse(readFileSync(`${OUT}/pages-baseline.json`, "utf8")) as { pages: { wpId: number; path: string; head: { schemaTypes: string[] } }[] };
  let changed = 0;
  for (const b of base.pages.filter((x) => !x.head.schemaTypes.includes("ImageObject"))) {
    const post = (await db().from("seo_posts").select("id").eq("wp_id", b.wpId).maybeSingle()).data as { id: string } | null;
    if (!post) continue;
    const { error } = await db().from("seo_post_schema").update({ schema_image: "none" }).eq("post_id", post.id).neq("schema_image", "none");
    if (error) throw new Error(`${b.path}: ${error.message} (apply migration 20261205000000_seo_focus_keywords_limit.sql first)`);
    console.log(`  ${b.path}: no schema image (as on the live page)`);
    changed++;
  }
  console.log(`Schema image setting checked for ${changed} page(s).`);
  process.exit(0);
}

const { parseLiveHead, mapLimit, importPages, WP_ORIGIN } = await import("../../src/modules/cms/services/wp-import");
const { decodeEntities } = await import("../../src/modules/cms/core/text");

// ── 1. Classification ────────────────────────────────────────────────────────
type WpPage = { id: number; slug: string; link: string; title: { rendered: string }; date_gmt: string; modified_gmt: string; menu_order: number; content: { rendered: string } };
const pages: WpPage[] = [];
for (let p = 1; ; p++) {
  const r = await fetch(`${WP_ORIGIN}/wp-json/wp/v2/pages?per_page=100&page=${p}&status=publish&_fields=id,slug,link,title,date_gmt,modified_gmt,menu_order,content`);
  if (!r.ok) break;
  const d = (await r.json()) as WpPage[];
  if (!d.length) break;
  pages.push(...d);
}

const APPEAL_SLUGS = /^(condition-8503|pic-4020|public-interest-criterion-4020|re-entry-ban|notice-of-intention|schedule-3-criteria|visa-cancellations|federal-circuit-court|section-48|aat-|appeal-review|visa-refusal-appeal)/;
const SUBCLASS_SLUGS = /^(bridging-visa-|subclass-143-)/;
const STORY_SLUGS = /(story|stories|case-study|approved|success)/;
type Kind = { group: string; postType: string | null; why: string; mode?: "html" | "elementor" | "empty" | "none" };

function classify(pg: WpPage): Kind {
  const c = pg.content.rendered;
  const text = `${pg.slug} ${decodeEntities(pg.title.rendered)}`.toLowerCase();
  const widgets = [...new Set([...c.matchAll(/data-widget_type="([^"]+)"/g)].map((m) => m[1].replace(/\.default$/, "")))];
  const onlyHtml = widgets.length > 0 && widgets.every((w) => w === "html");
  const restType = /^(subclass-189-visa|subclass-190-visa|subclass-870-visa|subclass-403-visa-australia)$/.test(pg.slug)
    ? "visa_subclass"
    : /occupation-list|skills-list|automotive-electrician-skills-assessment-australia$/.test(pg.slug)
      ? "occupation"
      : /success|stor(y|ies)/.test(pg.slug)
        ? "success_story"
        : "visa_solution";
  if (pg.slug === "blog") return { group: "excluded", postType: null, mode: "none", why: "WordPress posts index: the CMS blog list replaces it" };
  // Owner's decision (2026-12-06, replaces 2026-12-05): this URL serves Elementor page 3582, as Google sees it;
  // blog post 3477 (same URL, never shown on the live site) is in the CMS Trash.
  if (!onlyHtml) return { group: "rest", postType: restType, mode: widgets.length ? "elementor" : "empty", why: widgets.length ? `Elementor widgets (${widgets.join(", ")})` : "blank page (title only)" };
  if (/^migration-agent-/.test(pg.slug)) return { group: "rest", postType: restType, mode: "html", why: "city page" };
  if (pg.slug === "homepage") return { group: "rest", postType: restType, mode: "html", why: "homepage (HTML widget)" };
  const pv = /class="[^"]*\bpv-(section|wrap|h2)/.test(c);
  const story = /class="[^"]*\b(kicker|h-title|hero-badges)\b/.test(c);
  if (APPEAL_SLUGS.test(pg.slug) || (pv && /\b(appeal|tribunal|aat|art review)\b/.test(text))) return { group: "appeal", postType: "appeal_review", why: "appeal / review topic" };
  if (story || STORY_SLUGS.test(pg.slug)) return STORY_SLUGS.test(text) ? { group: "story", postType: "success_story", why: "client story" } : { group: "story", postType: "visa_solution", why: "visa solution (story design)" };
  if (pv && /anzsco|skills?-assessment|occupation/.test(text)) return { group: "occupation", postType: "occupation", why: "ANZSCO / skills assessment" };
  if (pv || SUBCLASS_SLUGS.test(pg.slug)) return { group: "subclass", postType: "visa_subclass", why: "visa subclass" };
  return { group: "pending", postType: null, why: "unknown HTML design" };
}

const classified = pages.map((pg) => ({ pg, kind: classify(pg) }));
mkdirSync(OUT, { recursive: true });
writeFileSync(
  `${OUT}/page-types.json`,
  JSON.stringify(classified.map(({ pg, kind }) => ({ path: new URL(pg.link).pathname, title: decodeEntities(pg.title.rendered), group: kind.group, cmsType: kind.postType, why: kind.why })), null, 1)
);
const byGroup: Record<string, number> = {};
for (const { kind } of classified) byGroup[kind.group] = (byGroup[kind.group] ?? 0) + 1;
console.log(`Classified ${pages.length} pages → ${OUT}/page-types.json`);
console.log("  " + Object.entries(byGroup).map(([g, n]) => `${g}: ${n}`).join(" | "));

const selected = classified.filter(({ kind }) => kind.group !== "pending" && kind.group !== "excluded" && (GROUP === "all" || kind.group === GROUP));
console.log(`\nGroup "${GROUP}": ${selected.length} page(s). Mode: ${APPLY ? "IMPORT" : "dry run (no database changes)"}`);
if (!selected.length) process.exit(0);

// ── 2. Extraction from the LIVE page ─────────────────────────────────────────
const uid = () => Math.random().toString(36).slice(2, 10);

type Prepared = Awaited<ReturnType<typeof prepare>>;
async function prepare(pg: WpPage, postType: string, mode: "html" | "elementor" | "empty" | "none" = "html") {
  const res = await fetch(pg.link, { redirect: "manual", headers: { "User-Agent": "MigrationRepublic-CMS-Importer/1.0" } });
  const html = res.status === 200 ? await res.text() : "";
  const head = parseLiveHead(html, res.status);
  const live = liveContent(html);
  if (live.root) unLazy(live.root);
  const containers = live.root ? htmlWidgetContainers(live.root) : [];
  const frag = live.doc.createElement("div") as unknown as Element;
  if (mode === "elementor") frag.innerHTML = live.root?.innerHTML ?? ""; // the whole Elementor page, verbatim
  else if (mode === "empty") frag.innerHTML = head.h1[0] ? `<h1 class="entry-title">${head.h1[0].replace(/&/g, "&amp;").replace(/</g, "&lt;")}</h1>` : ""; // WordPress shows only the title
  else frag.innerHTML = containers.map((c) => c.innerHTML).join("\n");

  // CSS from the page WITHOUT WP Rocket: its "Remove Unused CSS" strips the content's own <style>s.
  const raw = await fetchRawPage(pg.link);
  const { css, pageId, spacing } = await rawPageCss(raw.html, mode, WP_ORIGIN);
  const schema: Record<string, unknown>[] = [];
  for (const s of frag.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const j = JSON.parse(s.textContent ?? "");
      for (const n of (Array.isArray(j) ? j : j["@graph"] ?? [j]) as Record<string, unknown>[]) {
        const { "@context": _c, ...node } = n;
        void _c;
        schema.push(node);
      }
    } catch {
      /* broken JSON-LD on the live page is not carried over */
    }
  }
  frag.querySelectorAll("style, script, link, noscript").forEach((n) => n.remove());
  const images = [...frag.querySelectorAll("img")].map((i) => i.getAttribute("src") ?? "").filter(Boolean);
  for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)/g)) if (m[1].startsWith(`${WP_ORIGIN}/wp-content/uploads/`)) images.push(m[1]);

  const blocks: { id: string; type: string; data: Record<string, unknown> }[] = [{ id: uid(), type: "page_style", data: { css: scopePageCss(css, WP_ORIGIN, pageId) + (spacing ? "\n" + spacing : "") } }];
  let hero = false;
  for (const node of [...frag.childNodes]) {
    if (node.nodeType === 3) {
      const t = (node.textContent ?? "").trim();
      if (t) blocks.push({ id: uid(), type: "section", data: { html: `<p>${t.replace(/</g, "&lt;")}</p>` } });
      continue;
    }
    if (node.nodeType !== 1) continue;
    const el = node as unknown as Element;
    const isHero = !hero && (el.tagName === "H1" || !!el.querySelector("h1"));
    if (isHero) hero = true;
    blocks.push({ id: uid(), type: isHero ? "hero" : "section", data: { html: el.outerHTML } });
  }
  await live.close();
  return {
    wpId: pg.id, link: pg.link, title: decodeEntities(pg.title.rendered).replace(/<[^>]+>/g, "").trim(), slug: pg.slug, dateGmt: pg.date_gmt, modifiedGmt: pg.modified_gmt, menuOrder: pg.menu_order,
    postType, head, blocks, inPageSchema: schema, images: [...new Set(images)],
    stats: { status: res.status, widgets: mode === "html" ? containers.length : 1, cssBytes: css.length, sections: blocks.length - 1, hero },
  };
}

let n = 0;
const prepared: Prepared[] = await mapLimit(selected, 4, async ({ pg, kind }) => {
  const r = await prepare(pg, kind.postType as string, kind.mode ?? "html");
  if (++n % 25 === 0) console.log(`  read ${n}/${selected.length}`);
  return r;
});

// A page without H1 is only a problem when the live page HAS one (3 live pages have none: kept exactly so).
const problems = prepared.filter((p) => p.stats.status !== 200 || !p.stats.widgets || (!p.stats.hero && p.head.h1.length > 0));
const schemaTypes: Record<string, number> = {};
for (const p of prepared) for (const s of p.inPageSchema) schemaTypes[String(s["@type"])] = (schemaTypes[String(s["@type"])] ?? 0) + 1;
console.log(`
Pre-flight (${GROUP}):
  pages read                 ${prepared.length}
  live H1 per page           ${prepared.filter((p) => p.head.h1.length === 1).length} with one H1, ${prepared.filter((p) => !p.head.h1.length).length} without
  own CSS carried            ${prepared.filter((p) => p.stats.cssBytes).length} pages (avg ${Math.round(prepared.reduce((s, p) => s + p.stats.cssBytes, 0) / prepared.length / 1024)} KB)
  in-page schema carried     ${JSON.stringify(schemaTypes)}
  images to store            ${new Set(prepared.flatMap((p) => p.images)).size}
  fonts named in page CSS    ${[...fontsSeen.entries()].map(([f, c]) => `${f} (${c})`).join(", ") || "none"}
  problems                   ${problems.length}${problems.length ? "\n    " + problems.map((p) => `${new URL(p.link).pathname}: status ${p.stats.status}, widgets ${p.stats.widgets}, hero ${p.stats.hero}`).join("\n    ") : ""}`);

// --check: render every prepared page in memory exactly as the site will, and compare with the live baseline.
if (process.argv.includes("--check")) {
  const { renderExact } = await import("../../src/modules/cms/core/templates");
  const { optimizeTemplateHtml } = await import("../../src/modules/cms/core/template-optimize");
  const base = JSON.parse(readFileSync(`${OUT}/pages-baseline.json`, "utf8")) as { pages: { wpId: number; content: { headings: string[]; text: string; links: string[]; images: { src: string; alt: string }[] } }[] };
  const { Window } = await import("happy-dom");
  const w = new Window({ settings: { disableJavaScriptEvaluation: true } });
  const norm = (x: string) => (x ?? "").replace(/\s+/g, " ").trim();
  const tally: Record<string, string[]> = { headings: [], text: [], links: [], images: [] };
  for (const p of prepared) {
    const live = base.pages.find((b) => b.wpId === p.wpId)?.content;
    if (!live) continue;
    const d = w.document.createElement("div");
    d.innerHTML = optimizeTemplateHtml(renderExact(p.blocks));
    d.querySelectorAll("style, script, noscript").forEach((n) => n.remove());
    const path = new URL(p.link).pathname;
    const heads = [...d.querySelectorAll("h1, h2, h3, h4")].map((h) => `${h.tagName.toLowerCase()}: ${norm(h.textContent ?? "")}`);
    if (heads.join("\n") !== live.headings.join("\n")) {
      const i = heads.findIndex((h, k) => h !== live.headings[k]);
      tally.headings.push(`${path} #${i + 1} live "${live.headings[i] ?? "(none)"}" cms "${heads[i] ?? "(none)"}"`);
    }
    const text = norm(d.textContent ?? "");
    if (text !== live.text) {
      let i = 0;
      while (i < text.length && text[i] === live.text[i]) i++;
      tally.text.push(`${path}  live: …${live.text.slice(Math.max(0, i - 30), i + 50)}…  cms: …${text.slice(Math.max(0, i - 30), i + 50)}…`);
    }
    const links = [...new Set([...d.querySelectorAll("a[href]")].map((x) => x.getAttribute("href") as string))].sort();
    if (links.join("\n") !== live.links.join("\n")) tally.links.push(`${path} missing ${JSON.stringify(live.links.filter((l) => !links.includes(l)).slice(0, 2))} extra ${JSON.stringify(links.filter((l) => !live.links.includes(l)).slice(0, 2))}`);
    const imgs = [...d.querySelectorAll("img")].map((x) => `${x.getAttribute("src")} | ${x.getAttribute("alt") ?? ""}`);
    if (imgs.join("\n") !== live.images.map((x) => `${x.src} | ${x.alt}`).join("\n")) tally.images.push(`${path} live ${JSON.stringify(live.images.slice(0, 1))} cms ${JSON.stringify(imgs.slice(0, 1))}`);
  }
  await w.happyDOM.close();
  writeFileSync(`${OUT}/check-${GROUP}.json`, JSON.stringify(tally, null, 1));
  console.log("\nContent check (in memory, vs live baseline):");
  for (const [k, list] of Object.entries(tally)) console.log(`  ${list.length ? "✗" : "✓"} ${k.padEnd(9)} ${list.length ? `${list.length} differ, e.g. ${list[0]}` : `identical on all ${prepared.length}`}`);
}

if (!APPLY) {
  console.log("\nDry run only. Nothing was written to the database.");
  process.exit(0);
}

const { db } = await import("../../src/modules/cms/services/db");
const { getGeneralSettings } = await import("../../src/modules/cms/services/settings");
const { permissionsForRoles } = await import("../../src/modules/cms/core/permissions");
const admin = ((await db().from("seo_user_roles").select("user_id, seo_users!inner(id, email, name, status)").eq("role_id", "super_admin").eq("seo_users.status", "active").limit(1)).data ?? [])[0] as unknown as { seo_users: { id: string; email: string; name: string } } | undefined;
if (!admin) throw new Error("No active Super Admin found to own the imported pages.");
const actor = { ...admin.seo_users, status: "active" as const, roles: ["super_admin" as const], permissions: permissionsForRoles(["super_admin"]), authUserId: "" };
const runId = `wp-pages-${GROUP}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const report = await importPages(prepared.filter((p) => !problems.includes(p)), actor, await getGeneralSettings(), { runId, onProgress: (m) => console.log("  " + m) });
writeFileSync(`${OUT}/pages-import-${GROUP}.json`, JSON.stringify({ runId, ...report, notImported: problems.map((p) => p.link) }, null, 2));
console.log(`
Import finished (${runId}):
  imported ${report.imported.length} | skipped ${report.skipped.length} | failed ${report.failed.length} | images ${report.media}${report.skipped.length ? "\n  skipped: " + report.skipped.map((s) => `${s.slug} (${s.reason})`).join("; ") : ""}${report.failed.length ? "\n  failed: " + report.failed.map((s) => `${s.slug} (${s.error})`).join("; ") : ""}`);
process.exit(0);
