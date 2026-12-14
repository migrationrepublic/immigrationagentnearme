import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Link from "next/link";
import type { Metadata } from "next";
import { SITE_URL, BLOG_INDEX_PATH } from "@/config/site";
import { effectiveTitle } from "@/modules/cms/core/settings";
import { robotsContent } from "@/modules/cms/core/head";
import { getGeneralSettings } from "@/modules/cms/services/settings";
import { getPublicBlogPosts } from "@/modules/cms/services/public-posts";
import "@/components/website/cms-templates/blog-article.css";

/**
 * The blog list: every published CMS blog post, newest first, linking to its
 * WordPress URL (/{slug}/). Title, H1, robots and canonical as WordPress's
 * posts page (page 2425) printed them; WordPress had no description here.
 */
export const revalidate = 3600;

async function blogTitle(): Promise<string> {
  return effectiveTitle("", "Blog", await getGeneralSettings());
}

export async function generateMetadata(): Promise<Metadata> {
  const [title, posts] = await Promise.all([blogTitle(), getPublicBlogPosts()]);
  const url = SITE_URL + BLOG_INDEX_PATH;
  // As Rank Math on the posts page: social description = the newest post's excerpt, "[…]" appended.
  const social = posts[0]?.excerpt ? `${posts[0].excerpt} […]` : undefined;
  return {
    title: { absolute: title },
    description: null,
    alternates: { canonical: url },
    robots: robotsContent(true, true),
    openGraph: { locale: "en_US", type: "website", title, url, ...(social ? { description: social } : {}) },
    twitter: { card: "summary_large_image", title, ...(social ? { description: social } : {}) },
  };
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" });

export default async function BlogPage() {
  const [posts, title] = await Promise.all([getPublicBlogPosts(), blogTitle()]);

  // Plain list, like a default WordPress posts page: title, then each post's image, title, date, excerpt.
  return (
    <div className="min-h-screen flex flex-col bg-white font-sans">
      <Navbar />
      <main className="flex-grow">
        <section className="blog-list">
          <h1>{title}</h1>
          {posts.length > 0 ? (
            <div className="blog-grid">
              {posts.map((post, i) => (
                <article key={post.path} className="blog-item">
                  {post.featured && (
                    <Link href={post.path} tabIndex={-1} aria-hidden="true">
                      {/* eslint-disable-next-line @next/next/no-img-element -- stored media-library image, sized from its record */}
                      <img
                        src={post.featured.url}
                        alt=""
                        width={post.featured.width ?? undefined}
                        height={post.featured.height ?? undefined}
                        loading={i < 3 ? "eager" : "lazy"}
                      />
                    </Link>
                  )}
                  <h2>
                    <Link href={post.path}>{post.title}</Link>
                  </h2>
                  {post.publishedAt && (
                    <p className="blog-meta">
                      <time dateTime={post.publishedAt}>{fmtDate(post.publishedAt)}</time>
                    </p>
                  )}
                  {post.excerpt && <p>{post.excerpt}</p>}
                  <Link href={post.path} className="blog-more">
                    Read more »
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <p>No articles yet.</p>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
