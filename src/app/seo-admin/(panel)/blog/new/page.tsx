import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { loadEditorData } from "@/modules/cms/services/editor-data";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { PostEditor } from "@/components/seo-admin/editor/PostEditor";
import { Denied } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Add Post" };

export default async function NewPostPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await seoPageUser("/seo-admin/blog/new");
  if (!can(user, "post.create")) return <Denied permission="post.create" />;
  const data = await loadEditorData(null, sp.post_type || "post", user);
  return <PostEditor key="new" init={data} />;
}
