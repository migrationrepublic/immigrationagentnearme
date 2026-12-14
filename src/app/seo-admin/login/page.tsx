import type { Metadata } from "next";
import { getGeneralSettings } from "@/modules/cms/services/settings";
import { LoginForm } from "@/components/seo-admin/LoginForm";

export const metadata: Metadata = { title: "Log In" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/seo-admin") && !sp.next.startsWith("/seo-admin/login") ? sp.next : "/seo-admin";
  const settings = await getGeneralSettings().catch(() => null);
  const siteName = settings?.siteName ?? "SEO Admin";
  const initials =
    siteName
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "SA";
  return (
    <div className="sa-login">
      <div className="sa-login-logo" aria-hidden="true">
        {initials}
      </div>
      <h1>{siteName}</h1>
      <LoginForm next={next} />
      <p className="sa-muted" style={{ textAlign: "center" }}>
        Use your admin email and password.
      </p>
    </div>
  );
}
