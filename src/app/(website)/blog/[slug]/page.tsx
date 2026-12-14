import { notFound, permanentRedirect } from "next/navigation";
import { getPublicPost } from "@/modules/cms/services/public-posts";

/**
 * Old address of this Next.js site's blog posts (/blog/{slug}). The posts now
 * live in the CMS at their WordPress URL (/{slug}/), so this only redirects
 * there (308, permanent). No WordPress API calls.
 */
export const revalidate = 3600;

export default async function OldBlogPostUrl({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* keep it as it came */
  }
  const post = await getPublicPost(`/${decoded}/`);
  if (!post) notFound();
  permanentRedirect(post.path);
}
