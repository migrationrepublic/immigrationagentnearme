import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * src/proxy.ts gates SEO Admin and previews (spec §3.2). On the public site it
 * only keeps WordPress URL shapes (core/public-paths.ts); nothing else is touched.
 */

const claims = vi.hoisted(() => ({ sub: null as string | null }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: claims.sub ? { claims: { sub: claims.sub } } : null }) } }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const { proxy, config } = await import("@/proxy");

describe("SEO Admin proxy", () => {
  beforeEach(() => {
    claims.sub = null;
  });

  it("matches SEO Admin, previews, single-segment public paths and the old booking URL only", () => {
    expect(config.matcher).toEqual(["/seo-admin", "/seo-admin/:path*", "/preview/:path*", "/:slug([^/.]+)", "/book-a-consultation/"]);
  });

  it("public paths: adds the WordPress trailing slash to content slugs only, never touching app routes or files", async () => {
    const slash = await proxy(new NextRequest("https://site.test/subclass-482-visa-australia?x=1"));
    expect(slash.status).toBe(308);
    expect(slash.headers.get("location")).toBe("https://site.test/subclass-482-visa-australia/?x=1");
    expect(slash.headers.get("x-robots-tag")).toBeNull();
    for (const path of ["/subclass-482-visa-australia/", "/about", "/contact", "/pricing", "/adelaide", "/api", "/book-consultation"]) {
      const res = await proxy(new NextRequest(`https://site.test${path}`));
      expect(res.headers.get("location"), path).toBeNull();
      expect(res.headers.get("x-robots-tag"), path).toBeNull();
    }
  });

  it("sends WordPress's booking page to the hard-coded one (301)", async () => {
    for (const path of ["/book-a-consultation/", "/book-a-consultation"]) {
      const res = await proxy(new NextRequest(`https://site.test${path}`));
      expect(res.status).toBe(301);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/book-consultation");
    }
  });

  it("sends signed-out visitors to the login page with next, marked noindex/no-store", async () => {
    const res = await proxy(new NextRequest("https://site.test/seo-admin/blog?status=draft"));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/seo-admin/login");
    expect(loc.searchParams.get("next")).toBe("/seo-admin/blog?status=draft");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("lets the login page through without a session", async () => {
    const res = await proxy(new NextRequest("https://site.test/seo-admin/login"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("passes signed-in requests through with noindex headers", async () => {
    claims.sub = "user-1";
    const res = await proxy(new NextRequest("https://site.test/preview/00000000-0000-0000-0000-000000000000"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});
