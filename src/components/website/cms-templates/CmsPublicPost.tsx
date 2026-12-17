import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import { DesignedPost } from "@/components/website/cms-templates/DesignedPost";
import ContentLinkNavigation from "@/components/website/cms-templates/ContentLinkNavigation";
import type { PostRenderData, PublicPost } from "@/modules/cms/core/public-post";
import "./blog-article.css";

/**
 * A published CMS post on the public site, inside the site's own header and
 * footer. Template types (visa subclass, occupation, appeal, visa solution,
 * success story — the imported WordPress pages) render in their design or
 * verbatim ("exact" mode); blog posts render as a plain article (blog-article.css). Server component;
 * its only client JavaScript opens the content's internal links without a page reload.
 */

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" });

/** The body only (also used by the signed-in preview). */
export function CmsPostBody({ post }: { post: PostRenderData }) {
  if (post.design) {
    return <DesignedPost design={post.design} blocks={post.blocks} h1={post.h1} images={post.images} byline={post.byline} contact={post.contact} />;
  }
  const date = post.publishedAt ? fmtDate(post.publishedAt) : null;
  const authors = post.byline?.authors.length ? post.byline.authors.join(", ") : null;
  // Plain article, like a default WordPress post: title, date line, featured image, content.
  return (
    <article className="blog-article">
      <h1>{post.h1}</h1>
      {(date || authors) && (
        <p className="blog-meta">
          {date && <time dateTime={post.publishedAt ?? undefined}>{date}</time>}
          {date && authors ? " · " : null}
          {authors && `By ${authors}`}
        </p>
      )}
      {post.featured && (
        // eslint-disable-next-line @next/next/no-img-element -- stored media-library image, sized from its record
        <img
          className="blog-featured"
          src={post.featured.url}
          alt={post.featured.alt}
          width={post.featured.width ?? undefined}
          height={post.featured.height ?? undefined}
          fetchPriority="high"
        />
      )}
      {post.html && <div className="blog-content" dangerouslySetInnerHTML={{ __html: post.html }} />}
    </article>
  );
}

export function CmsPublicPost({ post }: { post: PublicPost }) {
  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: post.jsonLd }} />
        <CmsPostBody post={post} />
        <ContentLinkNavigation />
      </main>
      <Footer />
    </div>
  );
}
