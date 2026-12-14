import "server-only";
import { SITE_URL } from "@/config/site";
import { escapeHtml } from "../core/text";
import { db, must } from "./db";

/**
 * XML sitemaps (spec §12.1), with the live site's file names: the Rank Math
 * index /sitemap_index.xml → /post-sitemap.xml and /page-sitemapN.xml
 * (200 URLs per file, as Rank Math is configured on the live site). Category,
 * tag and author sitemaps are off on the live site, so they are not generated.
 */

export const URLS_PER_FILE = 200;

export interface SitemapUrl {
  loc: string;
  lastmod: string | null;
}
export interface SitemapFile {
  name: string;
  urls: SitemapUrl[];
}

export async function buildSitemapSet(): Promise<{ index: string; files: SitemapFile[]; excludedPublishedPosts: number; note: string }> {
  const [list, types] = await Promise.all([
    db().from("seo_post_list").select("id, post_type, slug, legacy_path, modified_at, published_at, robots_index, sitemap_include").eq("status", "published").order("published_at", { ascending: false }).limit(50_000),
    db().from("seo_post_types").select("id, sitemap_group"),
  ]);
  const rows = must(list, "build the sitemaps") as {
    id: string;
    post_type: string;
    slug: string;
    legacy_path: string | null;
    modified_at: string | null;
    published_at: string | null;
    robots_index: boolean;
    sitemap_include: boolean;
  }[];
  const groupOf = new Map(((types.data ?? []) as { id: string; sitemap_group: string }[]).map((t) => [t.id, t.sitemap_group]));
  // Canonical-to-self only: posts with a manual canonical elsewhere are excluded.
  const canon = ((await db().from("seo_post_seo").select("post_id, canonical_url").not("canonical_url", "is", null)).data ?? []) as { post_id: string; canonical_url: string }[];
  const canonicalBy = new Map(canon.map((c) => [c.post_id, c.canonical_url]));
  const included = rows.filter((r) => {
    if (!r.robots_index || !r.sitemap_include) return false;
    const c = canonicalBy.get(r.id);
    return !c || c.replace(/\/$/, "") === (SITE_URL + (r.legacy_path ?? `/${r.slug}/`)).replace(/\/$/, "");
  });
  const toUrl = (r: (typeof rows)[number]): SitemapUrl => ({ loc: SITE_URL + (r.legacy_path ?? `/${r.slug}/`), lastmod: r.modified_at ?? r.published_at });
  const posts = included.filter((r) => (groupOf.get(r.post_type) ?? "page") === "post").map(toUrl);
  const pages = included.filter((r) => (groupOf.get(r.post_type) ?? "page") === "page").map(toUrl);
  const files: SitemapFile[] = [];
  for (let i = 0; i < Math.max(posts.length, 1); i += URLS_PER_FILE) {
    const name = i === 0 ? "post-sitemap.xml" : `post-sitemap${i / URLS_PER_FILE + 1}.xml`;
    if (posts.length || i === 0) files.push({ name, urls: posts.slice(i, i + URLS_PER_FILE) });
  }
  for (let i = 0; i < pages.length; i += URLS_PER_FILE) files.push({ name: `page-sitemap${i / URLS_PER_FILE + 1}.xml`, urls: pages.slice(i, i + URLS_PER_FILE) });
  return {
    index: `${SITE_URL}/sitemap_index.xml`,
    files: files.filter((f) => f.urls.length),
    excludedPublishedPosts: rows.length - included.length,
    note: "Only published, indexable posts whose canonical is their own URL are listed. lastmod is the real modification date.",
  };
}

export function renderUrlset(urls: SitemapUrl[]): string {
  const body = urls.map((u) => `<url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : ""}</url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`;
}

export function renderSitemapIndex(files: SitemapFile[]): string {
  const body = files
    .map((f) => {
      const last = f.urls.reduce<string | null>((m, u) => (u.lastmod && (!m || u.lastmod > m) ? u.lastmod : m), null);
      return `<sitemap><loc>${escapeHtml(`${SITE_URL}/${f.name}`)}</loc>${last ? `<lastmod>${new Date(last).toISOString()}</lastmod>` : ""}</sitemap>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</sitemapindex>`;
}
