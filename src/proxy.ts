import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicRedirect } from "@/modules/cms/core/public-paths";

/**
 * Proxy for SEO Admin and post previews (spec §3.2), plus one public rule:
 * WordPress URL shapes for CMS content (core/public-paths.ts) — /{slug} → /{slug}/
 * (308) for slugs that are not application routes, and old WordPress URLs of
 * hard-coded pages (301). Nothing else on the public site is touched.
 *
 * SEO Admin / previews:
 * - refreshes the Supabase session cookie,
 * - sends signed-out visitors to /seo-admin/login?next=…,
 * - marks every response noindex + private/no-store.
 *
 * Real authorisation (roles, disabled accounts) happens in the layout and in
 * every API route; this is only the first gate.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!pathname.startsWith("/seo-admin") && !pathname.startsWith("/preview")) {
    const r = publicRedirect(pathname);
    if (!r) return NextResponse.next();
    // A plain URL: NextURL would strip the trailing slash again.
    return NextResponse.redirect(new URL(r.to + search, request.url).toString(), r.status);
  }
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname);

  let response = NextResponse.next({ request: { headers } });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let signedIn = false;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers } });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    try {
      const { data } = await supabase.auth.getClaims();
      signedIn = !!data?.claims?.sub;
    } catch {
      signedIn = false;
    }
  }

  const isLogin = pathname === "/seo-admin/login" || pathname.startsWith("/seo-admin/login/");
  if (!signedIn && !isLogin) {
    const login = request.nextUrl.clone();
    login.pathname = "/seo-admin/login";
    login.search = `?next=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(login);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    response = redirect;
  }

  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // Admin + previews; single-segment public paths without a dot (/{slug}, not files); the old booking URL.
  matcher: ["/seo-admin", "/seo-admin/:path*", "/preview/:path*", "/:slug([^/.]+)", "/book-a-consultation/"],
};
