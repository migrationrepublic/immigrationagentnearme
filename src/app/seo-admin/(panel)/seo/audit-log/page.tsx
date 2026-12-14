import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { AuditLogScreen } from "@/components/seo-admin/seo/AuditLogScreen";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Audit Log" };

export default async function Page() {
  const user = await seoPageUser("/seo-admin/seo/audit-log");
  if (!can(user, "audit.read")) return <Denied permission="audit.read" />;
  return <AuditLogScreen />;
}
