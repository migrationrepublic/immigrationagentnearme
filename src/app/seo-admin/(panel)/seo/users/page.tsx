import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { UsersScreen } from "@/components/seo-admin/seo/UsersScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Users & Roles" };

export default async function Page() {
  const user = await seoPageUser("/seo-admin/seo/users");
  if (!can(user, "users.manage")) return <Denied permission="users.manage" />;
  return <UsersScreen meId={user.id} />;
}
