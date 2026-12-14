import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { ReportsScreen } from "@/components/seo-admin/seo/ReportsScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "SEO Reports" };

export default async function Page() {
  const user = await seoPageUser("/seo-admin/seo/reports");
  if (!can(user, "seo.reports")) return <Denied permission="seo.reports" />;
  return <ReportsScreen />;
}
