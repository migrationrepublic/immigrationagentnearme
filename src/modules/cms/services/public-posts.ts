import "server-only";
import { unstable_cache } from "next/cache";
import { SITE_URL, localizeSiteLinks } from "@/config/site";
import { insertAutoToc, renderBlocksToHtml } from "../core/blocks";
import { isCmsPublicPath } from "../core/public-paths";
import { designFor } from "../core/templates";
import { imageSources } from "../core/template-optimize";
import { escapeJsonLd } from "../core/text";
import type { Block } from "../core/types";
import { db, toSeoError } from "./db";
import { CONTENT_TAG } from "./effects";
import { mediaRenderInfo } from "./media";
import { POST_SELECT, type PostRow } from "./post-data";
import { buildPostHead } from "./seo-head";
import { getGeneralSettings } from "./settings";
import type { GeneralSettings } from "../core/settings";
import type { BlogListItem, NewsItem, PostRenderData, PublicPost } from "../core/public-post";

export type { BlogListItem, NewsItem, PostRenderData, PublicPost };

export async function postRenderData(row: PostRow, settings: GeneralSettings): Promise<PostRenderData> {
  const h1 = (row.seo?.custom_h1 as string | undefined)?.trim() || row.title;
  const design = designFor(row.post_type);
  // WordPress page links follow this site's origin (identical HTML once SITE_URL is the WordPress domain).
  const blocks = JSON.parse(localizeSiteLinks(JSON.stringify(row.body_json?.blocks ?? []))) as Block[];
  // Sizes + responsive copies for every image (no layout shift, right-sized downloads).
  const images = design ? await mediaRenderInfo(imageSources(renderBlocksToHtml(blocks).html)) : {};
  let byline: PostRenderData["byline"] = null;
  if (row.show_updated_date) {
    const ids = (row.authors ?? []).filter((a) => a.role === "author").sort((a, b) => a.position - b.position).map((a) => a.author_id);
    const names = ids.length ? (((await db().from("seo_authors").select("id, display_name").in("id", ids)).data ?? []) as { id: string; display_name: string }[]) : [];
    byline = { updatedAt: row.modified_at ?? row.published_at, authors: ids.map((id) => names.find((n) => n.id === id)?.display_name).filter((n): n is string => !!n) };
  }
  return {
    postType: row.post_type,
    h1,
    design,
    blocks,
    html: design ? "" : localizeSiteLinks(insertAutoToc(row.body_html ?? "", settings.autoTocMinH2)),
    images,
    byline,
    contact: { phone: settings.organization.phone, email: settings.organization.email, siteUrl: SITE_URL, sameAs: settings.organization.sameAs },
    featured: row.featured ? { url: row.featured.url, alt: row.featured_alt_override ?? row.featured.alt ?? "", width: row.featured.width, height: row.featured.height } : null,
    publishedAt: row.published_at,
    modifiedAt: row.modified_at,
  };
}

async function loadPublicPost(path: string): Promise<PublicPost | null> {
  if (!isCmsPublicPath(path)) return null;
  // A database failure must NOT look like "page not found": a 404 tells Google to drop the URL.
  // Throwing gives a 5xx (Google retries later) and nothing is cached.
  const find = async (q: PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>) => {
    const { data, error } = await q;
    if (error) throw toSeoError(error, "load this page");
    return data;
  };
  const published = () => db().from("seo_posts").select(POST_SELECT).eq("status", "published");
  let data = await find(published().eq("legacy_path", path).maybeSingle());
  if (!data) data = await find(published().is("legacy_path", null).eq("slug", path.slice(1, -1)).maybeSingle());
  // WordPress collapses repeated hyphens when it looks a slug up (sanitize_title), so a link such
  // as /a--b/ serves /a-b/ with 200 and the page's own canonical. Same here (92 pages link to one).
  if (!data && path.includes("--")) return loadPublicPost(path.replace(/-{2,}/g, "-"));
  if (!data) return null;
  const row = data as unknown as PostRow;
  const settings = await getGeneralSettings();
  const [head, render] = await Promise.all([buildPostHead(row, settings), postRenderData(row, settings)]);
  return { ...render, path, metadata: head.head.metadata, jsonLd: escapeJsonLd(JSON.stringify(head.graph)) };
}

/**
 * The published post at a public path (/{slug}/), or null. Cached; every save,
 * publish or removal in SEO Admin refreshes it (CONTENT_TAG + the path).
 * SITE_URL is part of the key: the cached page holds absolute URLs (canonical,
 * og:url, schema, localized links), and Vercel's data cache outlives deployments,
 * so a domain change must never serve a page rendered for the old domain.
 */
export function getPublicPost(path: string): Promise<PublicPost | null> {
  return unstable_cache(() => loadPublicPost(path), ["cms-public-post", SITE_URL, path], { tags: [CONTENT_TAG], revalidate: 3600 })();
}


/** The newest published blog posts with their category names (homepage "Latest Migration News"). */
export function getLatestNews(limit = 10): Promise<NewsItem[]> {
  return unstable_cache(
    async () => {
      const res = await db()
        .from("seo_posts")
        .select("title, slug, legacy_path, excerpt, published_at, featured_alt_override, featured:seo_media!seo_posts_featured_media_id_fkey(url,alt,width,height), categories:seo_post_categories(category:seo_categories(name))")
        .eq("status", "published")
        .eq("post_type", "post")
        .order("published_at", { ascending: false })
        .limit(limit);
      if (res.error) throw toSeoError(res.error, "load the latest posts");
      const rows = (res.data ?? []) as unknown as { title: string; slug: string; legacy_path: string | null; excerpt: string; published_at: string | null; featured_alt_override: string | null; featured: { url: string; alt: string; width: number | null; height: number | null } | null; categories: { category: { name: string } | null }[] | null }[];
      return rows.map((r) => ({
        title: r.title,
        path: r.legacy_path || `/${r.slug}/`,
        excerpt: r.excerpt ?? "",
        publishedAt: r.published_at,
        featured: r.featured ? { ...r.featured, alt: r.featured_alt_override ?? r.featured.alt ?? "" } : null,
        categories: (r.categories ?? []).map((c) => c.category?.name).filter((n): n is string => !!n),
      }));
    },
    ["cms-latest-news", String(limit)],
    { tags: [CONTENT_TAG], revalidate: 3600 }
  )();
}

/** Published blog posts, newest first, for the /blog/ list. Cached like the posts. */
export function getPublicBlogPosts(): Promise<BlogListItem[]> {
  return unstable_cache(
    async () => {
      const res = await db()
        .from("seo_posts")
        .select("title, slug, legacy_path, excerpt, published_at, featured_alt_override, featured:seo_media!seo_posts_featured_media_id_fkey(url,alt,width,height)")
        .eq("status", "published")
        .eq("post_type", "post")
        .order("published_at", { ascending: false })
        .limit(1000);
      // A database failure must not publish (and cache) an empty blog list.
      if (res.error) throw toSeoError(res.error, "load the blog posts");
      const rows = (res.data ?? []) as unknown as { title: string; slug: string; legacy_path: string | null; excerpt: string; published_at: string | null; featured_alt_override: string | null; featured: { url: string; alt: string; width: number | null; height: number | null } | null }[];
      return rows.map((r) => ({
        title: r.title,
        path: r.legacy_path || `/${r.slug}/`,
        excerpt: r.excerpt ?? "",
        publishedAt: r.published_at,
        featured: r.featured ? { ...r.featured, alt: r.featured_alt_override ?? r.featured.alt ?? "" } : null,
      }));
    },
    ["cms-public-blog-list"],
    { tags: [CONTENT_TAG], revalidate: 3600 }
  )();
}
