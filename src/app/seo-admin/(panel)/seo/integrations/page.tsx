import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { IntegrationsScreen } from "@/components/seo-admin/seo/IntegrationsScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Integrations" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await seoPageUser("/seo-admin/seo/integrations");
  if (!can(user, "gsc.connect")) return <Denied permission="gsc.connect" />;
  const sp = await searchParams;
  return <IntegrationsScreen notice={sp.connected ? "Search Console connected." : sp.error ? `Error: ${sp.error}` : null} />;
}
