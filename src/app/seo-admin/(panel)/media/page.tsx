import Link from "next/link";
import type { Metadata } from "next";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { MediaBrowser } from "@/components/seo-admin/MediaLibrary";
import { PageHeader } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Media Library" };

export default async function MediaPage() {
  const user = await seoPageUser("/seo-admin/media");
  return (
    <>
      <PageHeader
        title="Media Library"
        subtitle="Files are checked by their real content (not the extension) and stored by year and month. Click an image to edit its alt text, title, caption and description."
      />
      <div className="postbox" style={{ height: "calc(100vh - 190px)", minHeight: 520, display: "flex", flexDirection: "column" }}>
        <MediaBrowser permissions={[...user.permissions]} />
      </div>
      <p>
        <Link href="/seo-admin/media">Refresh library</Link>
      </p>
    </>
  );
}
