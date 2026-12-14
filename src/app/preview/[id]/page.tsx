import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { can } from "@/modules/cms/core/permissions";
import { STATUS_LABELS } from "@/modules/cms/core/types";
import { CmsPostBody } from "@/components/website/cms-templates/CmsPublicPost";
import { getSeoAuth } from "@/modules/cms/services/auth";
import { loadPost, type PostRow } from "@/modules/cms/services/post-data";
import { postRenderData } from "@/modules/cms/services/public-posts";
import { SeoError } from "@/modules/cms/services/errors";
import { getGeneralSettings } from "@/modules/cms/services/settings";
import "../../seo-admin/seo-admin.css";

/**
 * Signed-in preview of any post status (spec §11.4). Never indexed or cached:
 * the proxy adds X-Robots-Tag + no-store and the page sets robots noindex.
 * The body is the HTML sanitized on save.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Preview",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await getSeoAuth();
  if (!auth.user) redirect(`/seo-admin/login?next=${encodeURIComponent(`/seo-admin/blog/${id}`)}`);
  if (!can(auth.user, "post.read")) return <p style={{ padding: 24 }}>Your account cannot preview posts.</p>;

  let row: PostRow | null = null;
  if (UUID.test(id)) {
    try {
      row = await loadPost(id);
    } catch (err) {
      if (!(err instanceof SeoError)) throw err;
    }
  }
  if (!row) return <p style={{ padding: 24 }}>This post does not exist.</p>;

  const settings = await getGeneralSettings();
  const banner = (
    <div className="sa-preview-banner" role="status">
      <strong>Preview</strong> — {STATUS_LABELS[row.status] ?? row.status}. This is not the live page and is never indexed. Saved changes only.{" "}
      <a href={`/seo-admin/blog/${row.id}`}>Back to the editor</a>
    </div>
  );
  // Same body as the public page (CmsPublicPost), without the site header and footer.
  return (
    <>
      {banner}
      <CmsPostBody post={await postRenderData(row, settings)} />
    </>
  );
}
