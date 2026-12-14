import "server-only";
import { SITE_URL } from "@/config/site";
import { emptyPayload } from "../core/payload";
import { computeView, type ComputedView, type ScoreContext } from "../core/post-view";
import { type GeneralSettings } from "../core/settings";
import { avoidReserved, slugify, uniqueSlug } from "../core/slug";
import type { ArticleType, EditorPayload, PostStatus } from "../core/types";
import { db, must, mustFind } from "./db";
import { getGeneralSettings } from "./settings";
import { SeoError } from "./errors";

/** Post rows ↔ editor payload, and the shared context every score uses. */

export const POST_SELECT = [
  "*",
  "seo:seo_post_seo(*)",
  "social:seo_post_social(*)",
  "schema:seo_post_schema(*)",
  "geo:seo_post_geo_aeo(*)",
  "featured:seo_media!seo_posts_featured_media_id_fkey(id,url,alt,title,filename,width,height)",
  "categories:seo_post_categories(category_id)",
  "tags:seo_post_tags(tag_id)",
  "authors:seo_post_authors(author_id,position,role)",
  "references:seo_post_references(*)",
].join(",");

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface PostRow {
  id: string;
  post_type: string;
  status: PostStatus;
  prior_status: string | null;
  title: string;
  slug: string;
  body_json: { blocks: any[] };
  body_html: string;
  excerpt: string;
  featured_media_id: string | null;
  featured_alt_override: string | null;
  featured_caption_override: string | null;
  primary_category_id: string | null;
  published_at: string | null;
  modified_at: string | null;
  scheduled_at: string | null;
  unpublish_behavior: "404" | "410" | "301" | null;
  trashed_at: string | null;
  version: number;
  word_count: number;
  reading_time_min: number;
  show_updated_date: boolean;
  language: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  wp_id: number | null;
  legacy_path: string | null;
  seo: any | null;
  social: any | null;
  schema: any | null;
  geo: any | null;
  featured: { id: string; url: string; alt: string; title: string; filename: string; width: number | null; height: number | null } | null;
  categories: { category_id: string }[] | null;
  tags: { tag_id: string }[] | null;
  authors: { author_id: string; position: number; role: string }[] | null;
  references: any[] | null;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function loadPost(id: string): Promise<PostRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFoundPost();
  return mustFind(await db().from("seo_posts").select(POST_SELECT).eq("id", id).maybeSingle(), "load the post", "post") as unknown as PostRow;
}

export const notFoundPost = () => new SeoError(404, "not_found", "This post does not exist or is in the Trash.");

export function rowToPayload(row: PostRow): EditorPayload {
  const base = emptyPayload(row.post_type, (row.schema?.article_type ?? "BlogPosting") as ArticleType);
  const seo = row.seo ?? {};
  const social = row.social ?? {};
  const schema = row.schema ?? {};
  const geo = row.geo ?? {};
  const authors = (row.authors ?? []).filter((a) => a.role === "author").sort((a, b) => a.position - b.position);
  const reviewer = (row.authors ?? []).find((a) => a.role === "reviewer");
  return {
    ...base,
    title: row.title,
    slug: row.slug,
    bodyJson: { blocks: row.body_json?.blocks ?? [] },
    excerpt: row.excerpt ?? "",
    featuredMediaId: row.featured_media_id,
    featuredAltOverride: row.featured_alt_override,
    featuredCaptionOverride: row.featured_caption_override,
    primaryCategoryId: row.primary_category_id,
    authorIds: authors.map((a) => a.author_id),
    tagIds: (row.tags ?? []).map((t) => t.tag_id),
    categoryIds: (row.categories ?? []).map((c) => c.category_id),
    reviewedBy: reviewer?.author_id ?? null,
    focusKeyword: seo.focus_keyword ?? "",
    additionalKeywords: Array.isArray(seo.additional_keywords) ? seo.additional_keywords : [],
    seoTitleRaw: seo.seo_title_raw ?? "",
    metaDescriptionRaw: seo.meta_description_raw ?? "",
    canonicalUrl: seo.canonical_url ?? "",
    robotsIndex: seo.robots_index ?? true,
    robotsFollow: seo.robots_follow ?? true,
    breadcrumbTitle: seo.breadcrumb_title ?? "",
    customH1: seo.custom_h1 ?? "",
    sitemapInclude: seo.sitemap_include ?? true,
    isCornerstone: seo.is_cornerstone ?? false,
    useSeoValues: social.use_seo_values ?? true,
    ogTitle: social.og_title ?? "",
    ogDescription: social.og_description ?? "",
    twitterCard: social.twitter_card ?? "summary_large_image",
    twitterTitle: social.twitter_title ?? "",
    twitterDescription: social.twitter_description ?? "",
    articleType: schema.article_type ?? base.articleType,
    faqEnabled: schema.faq_enabled ?? true,
    howtoEnabled: schema.howto_enabled ?? true,
    customJsonLd: schema.custom_jsonld ? JSON.stringify(schema.custom_jsonld, null, 2) : "",
    primaryQuestion: geo.primary_question ?? "",
    answerSummary: geo.answer_summary ?? "",
    primaryEntity: { name: geo.primary_entity?.name ?? "", sameAs: geo.primary_entity?.sameAs ?? "" },
    references: (row.references ?? [])
      .sort((a, b) => a.position - b.position)
      .map((r) => ({ title: r.title, url: r.url, publisher: r.publisher, publishedDate: r.published_date, note: r.note })),
    showUpdatedDate: row.show_updated_date ?? false,
    rankMath: seo.rank_math ?? null,
    version: row.version,
  };
}

/** Other non-trashed posts with the same focus keyword (case-insensitive). */
export async function keywordUsage(keyword: string, excludeId: string | null): Promise<number> {
  const kw = keyword.trim();
  if (!kw) return 0;
  let q = db()
    .from("seo_post_seo")
    .select("post_id, seo_posts!inner(status)", { count: "exact", head: true })
    .ilike("focus_keyword", kw.replace(/[%_\\]/g, (c) => `\\${c}`))
    .neq("seo_posts.status", "trashed");
  if (excludeId) q = q.neq("post_id", excludeId);
  const { count, error } = await q;
  if (error) {
    console.error("[cms/posts] keyword usage failed:", error);
    return 0;
  }
  return count ?? 0;
}

export async function brokenLinkCount(postId: string): Promise<number> {
  const { count } = await db().from("seo_links").select("id", { count: "exact", head: true }).eq("source_post_id", postId).gte("last_status", 400);
  return count ?? 0;
}

export async function scoreContextFor(
  row: Pick<PostRow, "id" | "legacy_path" | "featured" | "featured_alt_override">,
  payload: EditorPayload,
  settings?: GeneralSettings
): Promise<ScoreContext> {
  const s = settings ?? (await getGeneralSettings());
  const [used, broken] = await Promise.all([keywordUsage(payload.focusKeyword, row.id), brokenLinkCount(row.id)]);
  const featured = row.featured ? { url: row.featured.url, alt: row.featured_alt_override ?? row.featured.alt ?? "" } : null;
  return { settings: s, siteUrl: SITE_URL, legacyPath: row.legacy_path, keywordUsedBefore: used, brokenLinkCount: broken, featuredImage: featured };
}

export async function viewFor(row: PostRow, payload = rowToPayload(row)): Promise<{ view: ComputedView; ctx: ScoreContext }> {
  const ctx = await scoreContextFor(row, payload);
  return { view: computeView(payload, ctx), ctx };
}

// ── slugs ────────────────────────────────────────────────────────────────────
/** Taken by a live post of ANY type, a legacy path, or a 410 tombstone. */
export async function isSlugTaken(slug: string, excludeId: string | null): Promise<boolean> {
  const path = `/${slug}/`;
  let q = db().from("seo_posts").select("id").neq("status", "trashed").or(`slug.eq.${slug},legacy_path.eq.${path}`).limit(1);
  if (excludeId) q = q.neq("id", excludeId);
  const posts = must(await q, "check the slug") as { id: string }[];
  if (posts.length) return true;
  const tomb = must(await db().from("seo_url_tombstones").select("path").in("path", [path, `/${slug}`]).limit(1), "check the slug") as unknown[];
  return tomb.length > 0;
}

export async function makeUniqueSlug(wanted: string, title: string, excludeId: string | null): Promise<string> {
  const base = avoidReserved(slugify(wanted || title) || "untitled");
  return uniqueSlug(base, (c) => isSlugTaken(c, excludeId));
}

export async function postTypeDefaults(postType: string): Promise<{ id: string; articleType: ArticleType }> {
  const row = must(await db().from("seo_post_types").select("id, default_article_type").eq("id", postType).maybeSingle(), "load the post type") as
    | { id: string; default_article_type: ArticleType }
    | null;
  if (!row) return { id: "post", articleType: "BlogPosting" };
  return { id: row.id, articleType: row.default_article_type };
}
