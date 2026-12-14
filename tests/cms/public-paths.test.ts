import { describe, it, expect } from "vitest";
import { HARDCODED_PAGE_PATHS, isCmsPublicPath, publicRedirect } from "@/modules/cms/core/public-paths";

/** Which URLs the CMS serves on the public site (owner's decision 2026-12-07). */
describe("public CMS paths", () => {
  it("serves WordPress content at /{slug}/", () => {
    expect(isCmsPublicPath("/subclass-482-visa-australia/")).toBe(true);
    expect(isCmsPublicPath("/homepage/")).toBe(true);
  });

  it("never serves the hard-coded pages, app routes, nested paths or the slashless form", () => {
    for (const p of HARDCODED_PAGE_PATHS) expect(isCmsPublicPath(p), p).toBe(false);
    for (const p of ["/pricing/", "/adelaide/", "/api/", "/blog/", "/seo-admin/", "/a/b/", "/subclass-482", "/robots.txt", "/"]) expect(isCmsPublicPath(p), p).toBe(false);
  });

  it("redirects", () => {
    expect(publicRedirect("/subclass-482-visa-australia")).toEqual({ to: "/subclass-482-visa-australia/", status: 308 });
    expect(publicRedirect("/book-a-consultation/")).toEqual({ to: "/book-consultation", status: 301 });
    expect(publicRedirect("/book-a-consultation")).toEqual({ to: "/book-consultation", status: 301 });
    for (const p of ["/", "/about", "/Contact", "/subclass-482-visa-australia/", "/favicon.ico", "/tools/pr-calculator", "/api/stripe/webhook"]) expect(publicRedirect(p), p).toBeNull();
  });
});

describe("WordPress links on another origin", () => {
  it("point page links at SITE_URL, keep /wp-… files, other sites and the identity case", async () => {
    const { localizeSiteLinks, SITE_URL } = await import("@/config/site");
    const html = `<a href="https://migrationrepublic.com.au/subclass-482-visa-australia/">x</a><a href="https://www.migrationrepublic.com.au/">h</a><img src="https://migrationrepublic.com.au/wp-content/uploads/a.png"><a href="https://example.com/migrationrepublic.com.au/">e</a>`;
    const out = localizeSiteLinks(html);
    expect(out).toContain(`href="${SITE_URL}/subclass-482-visa-australia/"`);
    expect(out).toContain(`href="${SITE_URL}/"`);
    expect(out).toContain(`src="https://migrationrepublic.com.au/wp-content/uploads/a.png"`);
    expect(out).toContain(`href="https://example.com/migrationrepublic.com.au/"`);
    const json = JSON.stringify({ html: `<a href="https://migrationrepublic.com.au/visa/">v</a>` });
    expect(JSON.parse(localizeSiteLinks(json)).html).toBe(`<a href="${SITE_URL}/visa/">v</a>`);
  });
});
