import { NextResponse } from "next/server";
import { handler } from "@/modules/cms/services/api";
import { OAUTH_COOKIE, OAUTH_PATH, oauthStart } from "@/modules/cms/services/gsc";
import { requestOrigin } from "@/modules/cms/services/request-origin";

export const GET = handler("gsc.connect", async ({ req }) => {
  const access = new URL(req.url).searchParams.get("access") === "readonly" ? "readonly" : "full";
  const { url, cookie } = oauthStart(requestOrigin(req), access);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, secure: true, sameSite: "lax", path: OAUTH_PATH, maxAge: 600 });
  return res;
});
