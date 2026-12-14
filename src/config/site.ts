/**
 * The public site's origin and permalink rules — the ONE place a domain or URL
 * shape is defined (seo-admin-build-prompt.md §0: "never hard-code a domain
 * anywhere else"). Browser-safe.
 *
 * Migration Republic adaptation (docs/cms/SPEC_ADAPTATIONS.md): the live
 * WordPress site serves every post and page at the root with a trailing slash
 * (/{slug}/), categories at /category/{slug}/ and authors at /author/{slug}/.
 * These rules reproduce that exactly so no URL changes.
 */

/**
 * Public origin, no trailing slash. The site currently lives on
 * immigrationagentnearme.com; the move to migrationrepublic.com.au is the LAST
 * step of the project and is done by setting NEXT_PUBLIC_SITE_URL (no code change).
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://immigrationagentnearme.com").replace(/\/+$/, "");

/**
 * SITE_NOINDEX=1 marks a whole deployment as NOT for search engines (a test /
 * audit copy of the site): every response gets "X-Robots-Tag: noindex, nofollow"
 * (next.config.ts) and robots.txt disallows everything. Off unless set.
 */
export const SITE_NOINDEX = /^(1|true|yes)$/i.test(process.env.SITE_NOINDEX ?? "");

/**
 * The WordPress site's origin. Imported content links to it with absolute URLs
 * (https://migrationrepublic.com.au/{slug}/). Those page links are served with
 * SITE_URL's origin instead (localizeSiteLinks): identical HTML once SITE_URL is
 * that domain, and links that stay on a local or test build before the switch.
 */
export const LEGACY_SITE_ORIGIN = "https://migrationrepublic.com.au";

/**
 * Same-site absolute page links → SITE_URL. Files under /wp-… (uploads,
 * includes) keep their WordPress address until they are served here too.
 */
export function localizeSiteLinks(html: string): string {
  if (!html || SITE_URL === LEGACY_SITE_ORIGIN) return html;
  return html.replace(/https?:(\\?\/){2}(?:www\.)?migrationrepublic\.com\.au(?=\\?\/(?!wp-)|["'\s<)\\]|$)/g, SITE_URL);
}

/** Fallback display name; the real one is edited in SEO Admin → Settings. */
export const SITE_NAME_FALLBACK = "Migration Republic";

/** Byline used when a post has no author (author slug is always `editorial-team`). */
export const EDITORIAL_AUTHOR = { name: "Migration Republic Editorial Team", slug: "editorial-team" } as const;

export const BLOG_INDEX_PATH = "/blog/";

/**
 * Slugs a post may never take, because the URL already belongs to the
 * application or to WordPress conventions the site keeps. A post that asks for
 * one gets "-post" appended (spec §9).
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // spec §9
  "feed", "page", "author", "category", "tag", "admin",
  // application routes at the root of this site
  "seo-admin", "api", "preview", "sign", "auth", "blog", "tools", "book", "book-consultation", "pricing", "success", "visas",
  "about", "contact",
  // hard-coded city pages (src/app/(website)/[city]; data in src/modules/cms/legacy/data).
  // tests/cms/reserved-slugs.test.ts fails if a city page is added without reserving it here.
  "home", "adelaide", "brisbane", "canberra", "gold-coast", "melbourne", "perth", "sydney",
  // WordPress / crawler paths kept for compatibility
  "wp-admin", "wp-content", "wp-includes", "wp-json", "wp-login", "xmlrpc",
  "sitemap", "sitemap-index", "robots", "llms",
]);

/** Public path for a post: its exact imported WordPress path wins; otherwise /{slug}/. */
export function postPath(post: { slug: string; legacy_path?: string | null }): string {
  if (post.legacy_path) return post.legacy_path;
  return `/${post.slug}/`;
}

export function postUrl(post: { slug: string; legacy_path?: string | null }): string {
  return SITE_URL + postPath(post);
}

export const categoryPath = (slug: string) => `/category/${slug}/`;
export const tagPath = (slug: string) => `/tag/${slug}/`;
export const authorPath = (slug: string) => `/author/${slug}/`;

/** Absolute URL for a site-relative path (leaves absolute URLs alone). */
export function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return SITE_URL + (pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`);
}
