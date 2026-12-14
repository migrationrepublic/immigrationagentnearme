import Link from "next/link";
import type { Metadata } from "next";
import { loadEditorData, type EditorData } from "@/modules/cms/services/editor-data";
import { SeoError } from "@/modules/cms/services/errors";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { PostEditor } from "@/components/seo-admin/editor/PostEditor";
import { Notice } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Edit Post" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await seoPageUser(`/seo-admin/blog/${id}`);
  const missing = (
    <>
      <h1 className="wp-heading-inline">Edit Post</h1>
      <hr className="wp-header-end" />
      <Notice type="error">
        <p>
          This post does not exist or is in the Trash. <Link href="/seo-admin/blog?status=trashed">Open the Trash</Link>
        </p>
      </Notice>
    </>
  );
  if (!UUID.test(id)) return missing;

  let data: EditorData;
  try {
    data = await loadEditorData(id, "post", user);
  } catch (err) {
    if (err instanceof SeoError && err.status === 404) return missing;
    throw err;
  }
  if (!data.canEdit) {
    return (
      <>
        <h1 className="wp-heading-inline">Edit Post</h1>
        <hr className="wp-header-end" />
        <Notice type="error">
          <p>
            You do not have permission to edit this post. Authors can edit their own drafts and posts pending review. <Link href="/seo-admin/blog">Back to Posts</Link>
          </p>
        </Notice>
      </>
    );
  }
  return <PostEditor key={data.post.id} init={data} />;
}
