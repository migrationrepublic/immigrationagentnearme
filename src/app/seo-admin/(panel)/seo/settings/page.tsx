import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { SettingsScreen } from "@/components/seo-admin/seo/SettingsScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "SEO Settings" };

export default async function Page() {
  const user = await seoPageUser("/seo-admin/seo/settings");
  if (!can(user, "settings.seo_global")) return <Denied permission="settings.seo_global" />;
  return <SettingsScreen />;
}
