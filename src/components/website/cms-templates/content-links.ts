/**
 * Which links inside CMS content open in-app (no full page reload), like the menu's.
 * Browser-safe and free of React, so it can be tested on its own.
 */

/** Same-origin addresses that are not pages of the public website. */
const NOT_A_SITE_PAGE = /^\/(?:api|admin|seo-admin|preview|sign|auth|_next|wp-[^/]*)(?:\/|$)/i;

/** A file or an old static address (/guide.pdf, /story.html), not a page. */
const FILE = /\.[^/]+$/;

export interface ContentLink {
  /** The link's resolved, absolute URL. */
  href: string;
  target?: string | null;
  download?: boolean;
}

/** The path to open in-app, or null to leave the click to the browser. */
export function inAppPath(link: ContentLink, currentHref: string): string | null {
  if (link.download || (link.target && link.target.toLowerCase() !== "_self")) return null;
  let to: URL;
  let from: URL;
  try {
    from = new URL(currentHref);
    to = new URL(link.href, from);
  } catch {
    return null;
  }
  if (to.origin !== from.origin) return null;
  if (NOT_A_SITE_PAGE.test(to.pathname) || FILE.test(to.pathname)) return null;
  // Jump links (table of contents) on the page itself: the browser already handles them.
  if (to.hash && to.pathname === from.pathname && to.search === from.search) return null;
  return to.pathname + to.search + to.hash;
}
