import type { Metadata } from "next";
import { SITE_URL } from "@/config/site";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { AuthorsScreen } from "@/components/seo-admin/AuthorsScreen";

export const metadata: Metadata = { title: "Authors" };

export default async function AuthorsPage() {
  const user = await seoPageUser("/seo-admin/blog/authors");
  return <AuthorsScreen siteUrl={SITE_URL} canManage={can(user, "authors.manage")} />;
}
