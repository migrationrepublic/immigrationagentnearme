import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { IndexingScreen } from "@/components/seo-admin/seo/IndexingScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Sitemaps & Indexing" };

export default async function Page() {
  const user = await seoPageUser("/seo-admin/seo/indexing");
  if (!can(user, "seo.reports")) return <Denied permission="seo.reports" />;
  return <IndexingScreen canSubmit={can(user, "indexing.submit")} />;
}
