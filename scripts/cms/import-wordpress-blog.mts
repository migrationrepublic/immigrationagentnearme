/**
 * WordPress → CMS blog import (Migration Republic).
 *
 *   Dry run (default; reads WordPress, writes the baseline snapshot, changes NOTHING in the database):
 *     pnpm cms:import-blog
 *   Import:
 *     pnpm cms:import-blog --apply
 *
 * Safe to re-run: posts are matched by their WordPress id and skipped when already imported.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const APPLY = process.argv.includes("--apply");
const OUT = "migration/wordpress";

/*
 * --resync-keywords: set the focus keywords of already-imported posts AND pages
 * to the live Rank Math values in blog-baseline.json / pages-baseline.json
 * (entities decoded: Rank Math prints "&amp;", the stored keyword is "&").
 * Touches only seo_post_seo.focus_keyword / additional_keywords, then re-scores.
 */
if (process.argv.includes("--resync-keywords")) {
  const { existsSync } = await import("node:fs");
  const { db } = await import("../../src/modules/cms/services/db");
  const { refreshAnalysis } = await import("../../src/modules/cms/services/scoring-store");
  const { MAX_FOCUS_KEYWORDS } = await import("../../src/modules/cms/core/keywords");
  const { liveKeywords } = await import("../../src/modules/cms/services/wp-import");
  type Base = { wpId: number; path: string; head: { keywords: string[] } };
  const items: Base[] = [];
  for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const)
    if (existsSync(`${OUT}/${file}`)) items.push(...(JSON.parse(readFileSync(`${OUT}/${file}`, "utf8"))[key] as Base[]));
  let changed = 0;
  for (const b of items) {
    const post = (await db().from("seo_posts").select("id, seo:seo_post_seo(focus_keyword, additional_keywords)").eq("wp_id", b.wpId).maybeSingle()).data as unknown as { id: string; seo: { focus_keyword: string | null; additional_keywords: string[] } | null } | null;
    if (!post) continue;
    const live = liveKeywords(b.head.keywords).slice(0, MAX_FOCUS_KEYWORDS);
    const current = [post.seo?.focus_keyword ?? "", ...(post.seo?.additional_keywords ?? [])].filter(Boolean);
    if (JSON.stringify(live) === JSON.stringify(current)) continue;
    const { error } = await db().from("seo_post_seo").update({ focus_keyword: live[0] ?? null, additional_keywords: live.slice(1) }).eq("post_id", post.id);
    if (error) throw new Error(`${b.path}: ${error.message}${/check constraint/i.test(error.message) ? " (apply migration 20261205000000_seo_focus_keywords_limit.sql first)" : ""}`);
    await refreshAnalysis(post.id);
    console.log(`  ${b.path}: ${JSON.stringify(current)} → ${JSON.stringify(live)}`);
    changed++;
  }
  console.log(`Keywords re-synced for ${changed} item(s) (checked ${items.length}).`);
  process.exit(0);
}

const { collectBlog, importBlogPosts, WP_ORIGIN } = await import("../../src/modules/cms/services/wp-import");
const { db } = await import("../../src/modules/cms/services/db");
const { getGeneralSettings } = await import("../../src/modules/cms/services/settings");
const { effectiveTitle } = await import("../../src/modules/cms/core/settings");
const { permissionsForRoles } = await import("../../src/modules/cms/core/permissions");

console.log(`Source: ${WP_ORIGIN}  |  mode: ${APPLY ? "IMPORT" : "dry run (no database changes)"}`);
const data = await collectBlog((m) => console.log("  " + m));
const settings = await getGeneralSettings();

// Baseline: what Google sees today, per post (evidence for the zero-diff check).
mkdirSync(OUT, { recursive: true });
const baseline = data.posts.map((p) => ({ wpId: p.id, url: p.link, path: new URL(p.link).pathname, slug: p.slug, published: p.date_gmt + "Z", modified: p.modified_gmt + "Z", categories: p.categories, featuredMedia: p.featured_media, head: data.heads.get(p.id) }));
writeFileSync(`${OUT}/blog-baseline.json`, JSON.stringify({ takenAt: new Date().toISOString(), source: WP_ORIGIN, posts: baseline }, null, 2));

// Pre-flight report.
const heads = [...data.heads.values()];
const notOk = baseline.filter((b) => b.head?.status !== 200);
const templated = baseline.filter((b) => b.head && b.head.title === effectiveTitle("", (data.posts.find((p) => p.id === b.wpId)?.title.rendered ?? "").replace(/&#8217;/g, "’"), settings)).length;
const existing = ((await db().from("seo_posts").select("wp_id, slug, legacy_path").not("wp_id", "is", null)).data ?? []) as { wp_id: number }[];
const cmsPaths = new Set((((await db().from("seo_posts").select("slug, legacy_path").is("wp_id", null).neq("status", "trashed")).data ?? []) as { slug: string; legacy_path: string | null }[]).flatMap((r) => [r.legacy_path, `/${r.slug}/`]));
const clashes = baseline.filter((b) => cmsPaths.has(b.path));
const imgs = data.posts.reduce((n, p) => n + (p.content.rendered.match(/wp-content\/uploads\/[^"']+\.(png|jpe?g|webp|gif|avif)/gi)?.length ?? 0), 0);
console.log(`
Pre-flight:
  posts to import            ${data.posts.length} (already imported: ${existing.length})
  live pages answering 200   ${data.posts.length - notOk.length}${notOk.length ? `  ⚠ not 200: ${notOk.map((b) => `${b.path} (${b.head?.status})`).join(", ")}` : ""}
  titles = CMS template      ${templated}/${data.posts.length} (others keep their exact live title)
  with focus keywords        ${heads.filter((h) => h.keywords.length).length}
  noindex on live site       ${heads.filter((h) => /noindex/i.test(h.robots)).length}
  canonical elsewhere        ${baseline.filter((b) => b.head?.canonical && new URL(b.head.canonical).pathname !== b.path).length}
  featured images            ${data.posts.filter((p) => p.featured_media).length}
  images inside content      ${imgs}
  URL clashes with CMS posts ${clashes.length}${clashes.length ? ": " + clashes.map((c) => c.path).join(", ") : ""}
  categories / tags          ${data.categories.length} / ${data.tags.length}
Baseline written to ${OUT}/blog-baseline.json`);

if (!APPLY) {
  console.log("\nDry run only. Nothing was written to the database. Re-run with --apply to import.");
  process.exit(0);
}

const admin = ((await db().from("seo_user_roles").select("user_id, seo_users!inner(id, email, name, status)").eq("role_id", "super_admin").eq("seo_users.status", "active").limit(1)).data ?? [])[0] as unknown as { seo_users: { id: string; email: string; name: string } } | undefined;
if (!admin) throw new Error("No active Super Admin found to own the imported posts.");
const actor = { ...admin.seo_users, status: "active" as const, roles: ["super_admin" as const], permissions: permissionsForRoles(["super_admin"]), authUserId: "" };
const runId = `wp-blog-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const report = await importBlogPosts(data, actor, settings, { runId, onProgress: (m) => console.log("  " + m) });
writeFileSync(`${OUT}/blog-import-report.json`, JSON.stringify({ runId, ...report }, null, 2));
console.log(`
Import finished (${runId}):
  imported ${report.imported.length}
  skipped  ${report.skipped.length}${report.skipped.length ? "\n    " + report.skipped.map((s) => `${s.slug}: ${s.reason}`).join("\n    ") : ""}
  failed   ${report.failed.length}${report.failed.length ? "\n    " + report.failed.map((s) => `${s.slug}: ${s.error}`).join("\n    ") : ""}
  images   ${report.media}
Report: ${OUT}/blog-import-report.json`);
process.exit(0);
