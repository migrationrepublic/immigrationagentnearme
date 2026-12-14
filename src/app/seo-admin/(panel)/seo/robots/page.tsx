import type { Metadata } from "next";
import { SITE_URL } from "@/config/site";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { RobotsScreen } from "@/components/seo-admin/seo/RobotsScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Robots.txt" };

export default async function Page() {
  const user = await seoPageUser("/seo-admin/seo/robots");
  if (!can(user, "seo.reports")) return <Denied permission="seo.reports" />;
  return <RobotsScreen siteUrl={SITE_URL} canEdit={can(user, "robots.edit")} />;
}
