import { RESERVED_SLUGS } from "@/config/site";

/**
 * Which public URLs the CMS serves, and the URL rules that keep the WordPress
 * addresses exactly as Google knows them. Browser/edge-safe (used by src/proxy.ts).
 *
 * - CMS content lives at /{slug}/ with a trailing slash (WordPress permalinks).
 * - The hard-coded pages stay hard-coded (owner's decision 2026-12-07): Home,
 *   About, Contact and Book Consultation are never taken from the CMS, even
 *   though the WordPress import holds copies of them.
 */

/** WordPress pages that exist in the CMS but are served by the hard-coded site. */
export const HARDCODED_PAGE_PATHS: ReadonlySet<string> = new Set(["/", "/about/", "/contact/", "/book-a-consultation/"]);

/** WordPress URLs whose page is now a hard-coded page at another address (301). */
export const HARDCODED_PAGE_REDIRECTS: Readonly<Record<string, string>> = {
  "/book-a-consultation/": "/book-consultation",
};

/** /{one segment}/ — the only shape CMS content has at the root. */
const CMS_PATH = /^\/[^/.]+\/$/;

/** True when the CMS may serve this path (exact form with the trailing slash). */
export function isCmsPublicPath(path: string): boolean {
  return CMS_PATH.test(path) && !HARDCODED_PAGE_PATHS.has(path) && !RESERVED_SLUGS.has(path.slice(1, -1).toLowerCase());
}

/**
 * Redirect for a public request, or null to serve it as is:
 *  - a hard-coded page's old WordPress URL → that page (301);
 *  - /{slug} without the slash → /{slug}/ (308), only for slugs that are not
 *    application routes, so hard-coded pages, the API and webhooks keep their URLs.
 */
export function publicRedirect(pathname: string): { to: string; status: 301 | 308 } | null {
  const withSlash = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const moved = HARDCODED_PAGE_REDIRECTS[withSlash];
  if (moved) return { to: moved, status: 301 };
  const m = /^\/([^/.]+)$/.exec(pathname);
  if (m && !RESERVED_SLUGS.has(m[1].toLowerCase())) return { to: `${pathname}/`, status: 308 };
  return null;
}
