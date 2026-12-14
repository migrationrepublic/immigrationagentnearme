import "server-only";
import { classicBody } from "../core/blocks";
import { emptyPayload } from "../core/payload";
import { computeView } from "../core/post-view";
import { effectiveDescription, effectiveTitle, type GeneralSettings } from "../core/settings";
import { MAX_FOCUS_KEYWORDS } from "../core/keywords";
import { decodeEntities, extractImages, stripTags } from "../core/text";
import type { ArticleType, EditorPayload } from "../core/types";
import { db, must } from "./db";
import type { SeoUser } from "./auth";
import { addRevision, writeChildren } from "./posts";
import { uploadMedia } from "./media";
import { reindexPostLinks } from "./links";
import { refreshAnalysis } from "./scoring-store";
import { saveRedirect } from "./redirects";

/**
 * WordPress → CMS import of BLOG POSTS (spec §21, Migration Republic).
 *
 * Source of truth = what Google sees today:
 *  - content, dates, terms, featured image: the public WordPress REST API;
 *  - title, description, robots, canonical, OG/Twitter, focus keywords,
 *    article section: the LIVE page <head> (Rank Math output), not settings.
 *
 * Rules: the URL path is kept exactly (legacy_path); body HTML is kept as-is
 * (image URLs stay /wp-content/uploads/…, served from storage at cut-over);
 * images are stored unmodified at the same path; nothing notifies search
 * engines; re-running is safe (matched by wp_id).
 */

export const WP_ORIGIN = (process.env.WP_SOURCE_URL || "https://migrationrepublic.com.au").replace(/\/+$/, "");

export interface WpPost {
  id: number;
  date_gmt: string;
  modified_gmt: string;
  slug: string;
  status: string;
  link: string;
  title: { rendered: string };
  content: { rendered: string };
  excerpt: { rendered: string };
  featured_media: number;
  categories: number[];
  tags: number[];
}
export interface WpTerm {
  id: number;
  name: string;
  slug: string;
  description: string;
  parent?: number;
  count: number;
}

export interface LiveHead {
  status: number;
  title: string;
  description: string;
  robots: string;
  canonical: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  twitterCard: string;
  twitterTitle: string;
  twitterDescription: string;
  articleSection: string;
  keywords: string[];
  schemaTypes: string[];
  articleType: string;
  authorName: string;
  authorUrl: string;
  h1: string[];
}

// ── Fetching ─────────────────────────────────────────────────────────────────
async function getJson<T>(path: string): Promise<{ data: T; total: number; pages: number }> {
  const res = await fetch(`${WP_ORIGIN}/wp-json${path}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`WordPress API ${res.status} for ${path}`);
  return { data: (await res.json()) as T, total: Number(res.headers.get("x-wp-total") ?? 0), pages: Number(res.headers.get("x-wp-totalpages") ?? 1) };
}

async function getAll<T>(path: string): Promise<T[]> {
  const sep = path.includes("?") ? "&" : "?";
  const first = await getJson<T[]>(`${path}${sep}per_page=100&page=1`);
  const out = [...first.data];
  for (let p = 2; p <= first.pages; p++) out.push(...(await getJson<T[]>(`${path}${sep}per_page=100&page=${p}`)).data);
  return out;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    })
  );
  return out;
}

// ── Live <head> parsing ──────────────────────────────────────────────────────
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? "");
  return out;
}

/** Rank Math focus keywords as stored in WordPress: comma list, entities decoded. */
export function liveKeywords(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw.join(",") : String(raw ?? ""))
    .split(",")
    .map((k) => decodeEntities(k).trim())
    .filter(Boolean);
}

export function parseLiveHead(html: string, status = 200): LiveHead {
  const headEnd = html.indexOf("</head>");
  const head = headEnd > 0 ? html.slice(0, headEnd) : html;
  const meta = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.name ?? a.property ?? "").toLowerCase();
    if (key && a.content !== undefined && !meta.has(key)) meta.set(key, a.content);
  }
  const canonicalTag = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0])).find((a) => a.rel === "canonical");
  const ld: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1]);
      const graph = (j["@graph"] ?? (Array.isArray(j) ? j : [j])) as Record<string, unknown>[];
      ld.push(...graph);
    } catch {
      /* ignore broken JSON-LD */
    }
  }
  const article = ld.find((n) => ["BlogPosting", "Article", "NewsArticle"].includes(String(n["@type"])));
  const author = (article?.author ?? {}) as { name?: string; "@id"?: string };
  const body = headEnd > 0 ? html.slice(headEnd) : "";
  return {
    status,
    title: decodeEntities((/<title>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "").trim()),
    description: meta.get("description") ?? "",
    robots: meta.get("robots") ?? "",
    canonical: canonicalTag?.href ?? "",
    ogTitle: meta.get("og:title") ?? "",
    ogDescription: meta.get("og:description") ?? "",
    ogImage: meta.get("og:image") ?? "",
    twitterCard: meta.get("twitter:card") ?? "",
    twitterTitle: meta.get("twitter:title") ?? "",
    twitterDescription: meta.get("twitter:description") ?? "",
    articleSection: meta.get("article:section") ?? "",
    // Rank Math prints the stored keywords HTML-escaped ("&amp;"); the focus keyword itself is "&".
    keywords: liveKeywords(article?.keywords),
    schemaTypes: [...new Set(ld.map((n) => String(n["@type"])))].sort(),
    articleType: article ? String(article["@type"]) : "",
    authorName: author.name ?? "",
    authorUrl: author["@id"] ?? "",
    h1: [...body.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => stripTags(m[1])),
  };
}

export async function fetchLiveHead(url: string): Promise<LiveHead> {
  const res = await fetch(url, { headers: { "User-Agent": "MigrationRepublic-CMS-Importer/1.0 (+content migration)" }, redirect: "manual" });
  const html = res.status === 200 ? await res.text() : "";
  return parseLiveHead(html, res.status);
}

// ── Collection (read-only) ───────────────────────────────────────────────────
export interface Collected {
  posts: WpPost[];
  categories: WpTerm[];
  tags: WpTerm[];
  heads: Map<number, LiveHead>;
}

export async function collectBlog(onProgress?: (msg: string) => void): Promise<Collected> {
  const [posts, categories, tags] = await Promise.all([
    getAll<WpPost>("/wp/v2/posts?status=publish&_fields=id,date_gmt,modified_gmt,slug,status,link,title,content,excerpt,featured_media,categories,tags"),
    getAll<WpTerm>("/wp/v2/categories?_fields=id,name,slug,description,parent,count"),
    getAll<WpTerm>("/wp/v2/tags?_fields=id,name,slug,description,count"),
  ]);
  onProgress?.(`Found ${posts.length} published posts, ${categories.length} categories, ${tags.length} tags.`);
  const heads = new Map<number, LiveHead>();
  await mapLimit(posts, 4, async (p, i) => {
    heads.set(p.id, await fetchLiveHead(p.link));
    if ((i + 1) % 20 === 0) onProgress?.(`Read ${i + 1}/${posts.length} live pages…`);
  });
  return { posts, categories, tags, heads };
}

// ── Import ───────────────────────────────────────────────────────────────────
export interface ImportReport {
  imported: string[];
  skipped: { wpId: number; slug: string; reason: string }[];
  failed: { wpId: number; slug: string; error: string }[];
  media: number;
}

const pathOfLink = (link: string) => new URL(link).pathname;
const validSlug = (s: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

async function log(runId: string, level: "info" | "warn" | "error", message: string) {
  await db().from("seo_wp_migration_log").insert({ run_id: runId, level, message: message.slice(0, 4000) });
}

/** Categories and tags by wp_id or slug (kept exactly). Returns wp id → CMS id. */
export async function importTerms(kind: "category" | "tag", terms: WpTerm[]): Promise<Map<number, string>> {
  const table = kind === "category" ? "seo_categories" : "seo_tags";
  const map = new Map<number, string>();
  const ordered = [...terms].sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0));
  for (const t of ordered) {
    const existing = ((await db().from(table).select("id").or(`wp_id.eq.${t.id},slug.eq."${t.slug}"`).limit(1)).data ?? []) as { id: string }[];
    const row: Record<string, unknown> = { name: decodeEntities(t.name), slug: t.slug, description: decodeEntities(stripTags(t.description ?? "")), wp_id: t.id };
    if (kind === "category") row.parent_id = t.parent ? map.get(t.parent) ?? null : null;
    if (existing.length) {
      must(await db().from(table).update(row).eq("id", existing[0].id), `update ${kind} ${t.slug}`);
      map.set(t.id, existing[0].id);
    } else {
      const ins = must(await db().from(table).insert(row).select("id").single(), `create ${kind} ${t.slug}`) as { id: string };
      map.set(t.id, ins.id);
    }
  }
  return map;
}

/** Downloads one WordPress image and stores it UNCHANGED at the same path (wp-content/uploads/…). */
async function importImage(url: string, meta: { alt?: string; title?: string; caption?: string; wpId?: number }, actor: SeoUser): Promise<string | null> {
  const existing = ((await db().from("seo_media").select("id").eq("legacy_url", url).limit(1)).data ?? []) as { id: string }[];
  if (existing.length) return existing[0].id;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`image ${res.status}: ${url}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const path = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, "");
  const item = await uploadMedia({ bytes, name: path.split("/").pop() ?? "image" }, meta, actor, undefined, {
    allowGif: true,
    optimize: false,
    legacyUrl: url,
    wpId: meta.wpId,
    storagePath: path,
  });
  if (!(item as { legacy_url?: string | null }).legacy_url) await db().from("seo_media").update({ legacy_url: url }).eq("id", item.id).is("legacy_url", null);
  return item.id;
}

function sameUrl(a: string, b: string) {
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

/** SEO fields from the live <head>: stored only where the CMS template would print something else. */
export function applyLiveSeo(p: EditorPayload, head: LiveHead, ownPath: string, settings: GeneralSettings): void {
  p.seoTitleRaw = head.title && head.title !== effectiveTitle("", p.title, settings) ? head.title : "";
  p.metaDescriptionRaw = head.description && head.description !== effectiveDescription("", p.title, settings) ? head.description : "";
  p.canonicalUrl = head.canonical && !sameUrl(new URL(head.canonical, WP_ORIGIN).pathname, ownPath) ? head.canonical : "";
  const robots = head.robots.toLowerCase();
  p.robotsIndex = !/\bnoindex\b/.test(robots);
  p.robotsFollow = !/\bnofollow\b/.test(robots);
  p.sitemapInclude = p.robotsIndex;
  p.focusKeyword = head.keywords[0] ?? "";
  p.additionalKeywords = head.keywords.slice(1, MAX_FOCUS_KEYWORDS);
  const differs = (a: string, b: string) => !!a && a !== b;
  if (differs(head.ogTitle, head.title) || differs(head.ogDescription, head.description) || differs(head.twitterTitle, head.title) || differs(head.twitterDescription, head.description)) {
    p.useSeoValues = false;
    p.ogTitle = head.ogTitle;
    p.ogDescription = head.ogDescription;
    p.twitterTitle = head.twitterTitle;
    p.twitterDescription = head.twitterDescription;
  }
  p.twitterCard = head.twitterCard === "summary" ? "summary" : "summary_large_image";
}

/** Builds the editor payload so the CMS outputs exactly what the live page shows. */
export function payloadFor(wp: WpPost, head: LiveHead, settings: GeneralSettings, terms: { categories: Map<number, string>; tags: Map<number, string>; categoryNames: Map<number, string> }): EditorPayload {
  const title = decodeEntities(stripTags(wp.title.rendered)).trim();
  const p: EditorPayload = { ...emptyPayload("post", (["BlogPosting", "Article", "NewsArticle"].includes(head.articleType) ? head.articleType : "BlogPosting") as ArticleType) };
  p.title = title;
  p.slug = validSlug(wp.slug) ? wp.slug : wp.slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  p.bodyJson = { blocks: classicBody(wp.content.rendered) };
  p.excerpt = decodeEntities(stripTags(wp.excerpt.rendered)).replace(/\s*\[(…|&hellip;|\.\.\.)\]\s*$/, "").trim();
  p.categoryIds = wp.categories.map((c) => terms.categories.get(c)).filter((x): x is string => !!x);
  p.tagIds = wp.tags.map((t) => terms.tags.get(t)).filter((x): x is string => !!x);
  // Primary category = the one Rank Math prints as article:section.
  const primaryWp = wp.categories.find((c) => terms.categoryNames.get(c) === head.articleSection) ?? wp.categories.find((c) => !/^uncategori[sz]ed$/i.test(terms.categoryNames.get(c) ?? "")) ?? wp.categories[0];
  p.primaryCategoryId = (primaryWp && terms.categories.get(primaryWp)) || p.categoryIds[0] || null;
  p.authorIds = []; // editorial byline (the live schema exposes a login e-mail as author name)
  applyLiveSeo(p, head, pathOfLink(wp.link), settings);
  return p;
}

export async function importBlogPosts(data: Collected, actor: SeoUser, settings: GeneralSettings, opts: { runId: string; onProgress?: (msg: string) => void }): Promise<ImportReport> {
  const report: ImportReport = { imported: [], skipped: [], failed: [], media: 0 };
  const categories = await importTerms("category", data.categories);
  const tags = await importTerms("tag", data.tags);
  const categoryNames = new Map(data.categories.map((c) => [c.id, decodeEntities(c.name)]));
  await log(opts.runId, "info", `Terms: ${categories.size} categories, ${tags.size} tags.`);

  for (const [i, wp] of data.posts.entries()) {
    const head = data.heads.get(wp.id);
    const legacyPath = pathOfLink(wp.link);
    let insertedId: string | null = null; // rolled back if anything after the insert fails
    try {
      if (!head || head.status !== 200) {
        report.skipped.push({ wpId: wp.id, slug: wp.slug, reason: `live page answered ${head?.status ?? "nothing"}` });
        continue;
      }
      const already = ((await db().from("seo_posts").select("id").eq("wp_id", wp.id).limit(1)).data ?? []) as { id: string }[];
      if (already.length) {
        report.skipped.push({ wpId: wp.id, slug: wp.slug, reason: "already imported" });
        continue;
      }
      const clash = ((await db().from("seo_posts").select("id, title").neq("status", "trashed").or(`legacy_path.eq."${legacyPath}",slug.eq."${wp.slug}"`).limit(1)).data ?? []) as { id: string; title: string }[];
      if (clash.length) {
        report.skipped.push({ wpId: wp.id, slug: wp.slug, reason: `URL already used by CMS post "${clash[0].title}"` });
        continue;
      }

      const p = payloadFor(wp, head, settings, { categories, tags, categoryNames });

      // Featured image (+ its WordPress alt/title), then every image in the body.
      let featuredId: string | null = null;
      if (wp.featured_media) {
        const m = (await getJson<{ source_url: string; alt_text: string; title: { rendered: string }; caption: { rendered: string } }>(`/wp/v2/media/${wp.featured_media}?_fields=source_url,alt_text,title,caption`)).data;
        featuredId = await importImage(m.source_url, { alt: m.alt_text, title: decodeEntities(stripTags(m.title.rendered)), caption: decodeEntities(stripTags(m.caption.rendered)), wpId: wp.featured_media }, actor);
        report.media++;
      }
      for (const img of extractImages(wp.content.rendered)) {
        if (!img.src.startsWith(`${WP_ORIGIN}/wp-content/uploads/`)) continue;
        await importImage(img.src, { alt: img.alt }, actor);
        report.media++;
      }
      p.featuredMediaId = featuredId;

      const view = computeView(p, { settings, siteUrl: WP_ORIGIN, legacyPath, keywordUsedBefore: 0, brokenLinkCount: 0, featuredImage: null });
      const inserted = must(
        await db()
          .from("seo_posts")
          .insert({
            post_type: "post",
            status: "published",
            title: p.title,
            slug: p.slug,
            legacy_path: legacyPath,
            body_json: p.bodyJson,
            body_html: view.render.html,
            excerpt: p.excerpt,
            featured_media_id: featuredId,
            primary_category_id: p.primaryCategoryId,
            published_at: `${wp.date_gmt}Z`,
            modified_at: `${wp.modified_gmt}Z`,
            word_count: view.render.wordCount,
            reading_time_min: view.render.readingTimeMin,
            show_updated_date: false,
            created_by: actor.id,
            wp_id: wp.id,
          })
          .select("id")
          .single(),
        `import "${wp.slug}"`
      ) as { id: string };
      insertedId = inserted.id;
      await writeChildren(inserted.id, p, view, null, featuredId);
      await addRevision(inserted.id, "create", "published", p, actor.id, { total: view.sheet.total }, "wordpress-import");
      await db().from("seo_wp_post_source").upsert({ wp_id: wp.id, post_id: inserted.id, raw_post: wp, rankmath_head: JSON.stringify(head) }, { onConflict: "wp_id" });
      report.imported.push(inserted.id);
      await log(opts.runId, "info", `Imported ${legacyPath}`);
    } catch (err) {
      // No half-imported posts: remove the row (children cascade) so a re-run starts clean.
      if (insertedId) await db().from("seo_posts").delete().eq("id", insertedId);
      report.failed.push({ wpId: wp.id, slug: wp.slug, error: (err as Error).message });
      await log(opts.runId, "error", `Failed ${legacyPath}: ${(err as Error).message}`);
    }
    if ((i + 1) % 10 === 0) opts.onProgress?.(`Imported ${i + 1}/${data.posts.length}…`);
  }

  // Finalize: link graph + SEO scores. No search-engine pings (nothing changed for them).
  opts.onProgress?.("Indexing links and scoring…");
  await mapLimit(report.imported, 4, async (id) => {
    await reindexPostLinks(id);
    await refreshAnalysis(id);
  });

  // The live author archive (it exposes the WordPress login e-mail) points to the editorial byline.
  const authorPaths = [...new Set([...data.heads.values()].map((h) => h.authorUrl).filter((u) => u.startsWith(WP_ORIGIN)).map((u) => new URL(u).pathname))];
  for (const path of authorPaths) {
    try {
      await saveRedirect({ source_path: path, target_url: "/author/editorial-team/", http_code: 301, notes: "WordPress author archive (imported)" }, actor, undefined, { auto: true });
    } catch (err) {
      await log(opts.runId, "warn", `Author redirect ${path}: ${(err as Error).message}`);
    }
  }
  await log(opts.runId, "info", `Done: ${report.imported.length} imported, ${report.skipped.length} skipped, ${report.failed.length} failed.`);
  return report;
}


// ── Pages (exact mode) ───────────────────────────────────────────────────────
/**
 * A WordPress page prepared by the import script from the LIVE rendered page:
 * its own blocks (hero with the live H1 + sections, verbatim), its own scoped
 * CSS (a page_style block) and the schema it carries inside its content.
 */
export interface PreparedPage {
  wpId: number;
  link: string;
  title: string;
  slug: string;
  dateGmt: string;
  modifiedGmt: string;
  menuOrder: number;
  postType: string;
  head: LiveHead;
  blocks: import("../core/types").Block[];
  inPageSchema: Record<string, unknown>[];
  images: string[];
}

export async function importPages(items: PreparedPage[], actor: SeoUser, settings: GeneralSettings, opts: { runId: string; onProgress?: (msg: string) => void }): Promise<ImportReport> {
  const report: ImportReport = { imported: [], skipped: [], failed: [], media: 0 };
  for (const [i, pg] of items.entries()) {
    const legacyPath = pathOfLink(pg.link);
    let insertedId: string | null = null; // rolled back if anything after the insert fails
    try {
      const already = ((await db().from("seo_posts").select("id").eq("wp_id", pg.wpId).limit(1)).data ?? []) as { id: string }[];
      if (already.length) {
        report.skipped.push({ wpId: pg.wpId, slug: pg.slug, reason: "already imported" });
        continue;
      }
      const clash = ((await db().from("seo_posts").select("id, title, wp_id").neq("status", "trashed").or(`legacy_path.eq."${legacyPath}",slug.eq."${pg.slug}"`).limit(1)).data ?? []) as { id: string; title: string }[];
      if (clash.length) {
        report.skipped.push({ wpId: pg.wpId, slug: pg.slug, reason: `URL already used by CMS post "${clash[0].title}"` });
        continue;
      }
      for (const src of pg.images) {
        if (!src.startsWith(`${WP_ORIGIN}/wp-content/uploads/`)) continue;
        try {
          await importImage(src, {}, actor);
          report.media++;
        } catch (err) {
          await log(opts.runId, "warn", `Image ${src}: ${(err as Error).message}`);
        }
      }
      const article = (["BlogPosting", "Article", "NewsArticle"].includes(pg.head.articleType) ? pg.head.articleType : "Article") as ArticleType;
      const p: EditorPayload = { ...emptyPayload(pg.postType, article) };
      p.title = pg.title;
      p.slug = validSlug(pg.slug) ? pg.slug : pg.slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      p.bodyJson = { blocks: pg.blocks };
      p.authorIds = [];
      p.faqEnabled = false; // the page's own FAQ schema is carried verbatim (inPageSchema)
      p.howtoEnabled = false;
      applyLiveSeo(p, pg.head, legacyPath, settings);
      const h1 = pg.head.h1[0] ?? "";
      p.customH1 = h1 && h1 !== p.title ? h1 : "";

      const view = computeView(p, { settings, siteUrl: WP_ORIGIN, legacyPath, keywordUsedBefore: 0, brokenLinkCount: 0, featuredImage: null });
      const inserted = must(
        await db()
          .from("seo_posts")
          .insert({
            post_type: pg.postType,
            status: "published",
            title: p.title,
            slug: p.slug,
            legacy_path: legacyPath,
            body_json: p.bodyJson,
            body_html: view.render.html,
            excerpt: "",
            published_at: `${pg.dateGmt}Z`,
            modified_at: `${pg.modifiedGmt}Z`,
            word_count: view.render.wordCount,
            reading_time_min: view.render.readingTimeMin,
            show_updated_date: false,
            created_by: actor.id,
            wp_id: pg.wpId,
            menu_order: pg.menuOrder,
          })
          .select("id")
          .single(),
        `import "${pg.slug}"`
      ) as { id: string };
      insertedId = inserted.id;
      await writeChildren(inserted.id, p, view, pg.inPageSchema.length ? pg.inPageSchema : null, null);
      // Rank Math added no schema image on this live page: keep it that way (column from migration 20261205000000).
      if (!pg.head.schemaTypes.includes("ImageObject")) must(await db().from("seo_post_schema").update({ schema_image: "none" }).eq("post_id", inserted.id), "save the schema image setting");
      await addRevision(inserted.id, "create", "published", p, actor.id, { total: view.sheet.total }, "wordpress-import");
      await db().from("seo_wp_post_source").upsert({ wp_id: pg.wpId, post_id: inserted.id, raw_post: { link: pg.link, title: pg.title, type: "page" }, rankmath_head: JSON.stringify(pg.head) }, { onConflict: "wp_id" });
      report.imported.push(inserted.id);
      await log(opts.runId, "info", `Imported page ${legacyPath} as ${pg.postType}`);
    } catch (err) {
      // No half-imported posts: remove the row (children cascade) so a re-run starts clean.
      if (insertedId) await db().from("seo_posts").delete().eq("id", insertedId);
      report.failed.push({ wpId: pg.wpId, slug: pg.slug, error: (err as Error).message });
      await log(opts.runId, "error", `Failed page ${legacyPath}: ${(err as Error).message}`);
    }
    if ((i + 1) % 10 === 0) opts.onProgress?.(`Imported ${i + 1}/${items.length}…`);
  }
  opts.onProgress?.("Indexing links and scoring…");
  await mapLimit(report.imported, 4, async (id) => {
    await reindexPostLinks(id);
    await refreshAnalysis(id);
  });
  await log(opts.runId, "info", `Pages done: ${report.imported.length} imported, ${report.skipped.length} skipped, ${report.failed.length} failed.`);
  return report;
}
