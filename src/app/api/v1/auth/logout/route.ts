import { NextResponse } from "next/server";
import { createClientForAction } from "@/lib/supabase/server";
import { getSeoAuthUncached } from "@/modules/cms/services/auth";
import { isSameOrigin, errorResponse } from "@/modules/cms/services/api";
import { logAudit, requestMeta } from "@/modules/cms/services/audit";
import { SeoError } from "@/modules/cms/services/errors";

/**
 * POST /api/v1/auth/logout — signs out of Supabase (shared with the CRM login),
 * audits `auth.logout` and redirects (303) to the SEO Admin login page.
 */
export async function POST(req: Request): Promise<Response> {
  try {
    if (!isSameOrigin(req)) {
      throw new SeoError(403, "invalid_csrf_token", "Cross-site request rejected. Reload the page and try again.");
    }
    const auth = await getSeoAuthUncached();
    const supabase = await createClientForAction();
    await supabase.auth.signOut();
    if (auth.user) {
      await logAudit({
        actorId: auth.user.id,
        actorRole: auth.user.roles.join(","),
        action: "auth.logout",
        entityType: "user",
        entityId: auth.user.id,
        meta: requestMeta(req),
      });
    }
    return NextResponse.redirect(new URL("/seo-admin/login", req.url), 303);
  } catch (err) {
    return errorResponse(err);
  }
}
