import { after } from "next/server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSeoAuth } from "@/modules/cms/services/auth";
import { getGeneralSettings } from "@/modules/cms/services/settings";
import { db } from "@/modules/cms/services/db";
import { tickScheduler } from "@/modules/cms/services/jobs";
import { ROLE_LABELS } from "@/modules/cms/core/permissions";
import { SeoAdminChrome } from "@/components/seo-admin/SeoAdminChrome";

/** Gate + chrome for every signed-in SEO Admin screen (spec §3.2). */
export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const auth = await getSeoAuth();
  if (!auth.user) {
    if (auth.reason === "signed_out") {
      const path = (await headers()).get("x-pathname") || "/seo-admin";
      redirect(`/seo-admin/login?next=${encodeURIComponent(path)}`);
    }
    return (
      <div className="sa-login">
        <div className="sa-login-logo" aria-hidden="true">
          SA
        </div>
        <div className="notice notice-error">
          <div>
            <p>{auth.reason === "disabled" ? "Your SEO Admin account is disabled." : "Your account does not have access to SEO Admin."}</p>
            <p className="sa-muted">Ask a Super Admin for access, or sign in with a different account.</p>
          </div>
        </div>
        <form method="post" action="/api/v1/auth/logout">
          <button type="submit" className="button button-primary">
            Log out and switch account
          </button>
        </form>
      </div>
    );
  }
  const user = auth.user;

  const [settings, types] = await Promise.all([
    getGeneralSettings(),
    db().from("seo_post_types").select("id, plural").order("menu_order"),
  ]);

  // Publish due scheduled posts after the response is sent (throttled; never throws).
  after(() => tickScheduler());

  return (
    <SeoAdminChrome
      name={user.name || user.email}
      roles={user.roles.map((r) => ROLE_LABELS[r] ?? r).join(", ")}
      siteName={settings.siteName}
      postTypes={(types.data ?? []) as { id: string; plural: string }[]}
      permissions={[...user.permissions]}
    >
      {children}
    </SeoAdminChrome>
  );
}
