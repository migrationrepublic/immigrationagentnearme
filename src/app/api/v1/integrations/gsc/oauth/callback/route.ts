import { NextResponse } from "next/server";
import { handler } from "@/modules/cms/services/api";
import { OAUTH_COOKIE, OAUTH_PATH, oauthCallback } from "@/modules/cms/services/gsc";
import { SeoError } from "@/modules/cms/services/errors";
import { requestOrigin } from "@/modules/cms/services/request-origin";

export const GET = handler("gsc.connect", async ({ req, user, meta }) => {
  const url = new URL(req.url);
  const origin = requestOrigin(req);
  const back = new URL("/seo-admin/seo/integrations", origin);
  const cookie = req.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${OAUTH_COOKIE}=`))?.slice(OAUTH_COOKIE.length + 1);
  try {
    if (url.searchParams.get("error")) throw new SeoError(400, "oauth_denied", "Access was not granted in Google.");
    await oauthCallback(origin, url.searchParams.get("code") ?? "", url.searchParams.get("state") ?? "", cookie ? decodeURIComponent(cookie) : undefined, user, meta);
    back.searchParams.set("connected", "1");
  } catch (err) {
    back.searchParams.set("error", err instanceof SeoError ? err.message : "Connecting Search Console failed. Try again.");
  }
  const res = NextResponse.redirect(back, 303);
  res.cookies.set(OAUTH_COOKIE, "", { path: OAUTH_PATH, maxAge: 0 });
  return res;
});
