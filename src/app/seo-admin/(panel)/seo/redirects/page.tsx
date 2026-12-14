import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { RedirectsScreen } from "@/components/seo-admin/seo/RedirectsScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Redirects" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await seoPageUser("/seo-admin/seo/redirects");
  if (!can(user, "redirects.edit")) return <Denied permission="redirects.edit" />;
  const sp = await searchParams;
  return <RedirectsScreen initialSource={sp.source ?? ""} />;
}
