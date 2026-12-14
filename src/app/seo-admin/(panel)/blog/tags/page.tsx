import type { Metadata } from "next";
import { SITE_URL } from "@/config/site";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { TaxonomyScreen } from "@/components/seo-admin/TaxonomyScreen";

export const metadata: Metadata = { title: "Tags" };

export default async function TagsPage() {
  const user = await seoPageUser("/seo-admin/blog/tags");
  return <TaxonomyScreen kind="tag" siteUrl={SITE_URL} canManage={can(user, "taxonomy.manage")} />;
}
