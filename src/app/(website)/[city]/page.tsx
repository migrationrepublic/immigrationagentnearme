import { getParsedContent, getAllSlugs } from "@/modules/cms/legacy/get-content";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CmsPublicPost } from "@/components/website/cms-templates/CmsPublicPost";
import { getPublicPost } from "@/modules/cms/services/public-posts";
import Navbar from "@/components/website/Navbar";
import Hero from "@/components/website/Hero";
import FAQ from "@/components/website/FAQ";
import Footer from "@/components/website/Footer";
import TextRenderer from "@/components/website/TextRenderer";
import VisaServicesGrid from "@/components/website/VisaServicesGrid";
import {
  generateLocalBusinessSchema,
  generateFAQSchema,
  generateBreadcrumbSchema,
} from "@/modules/seo/json-ld";

/**
 * Root-level pages: the hard-coded city pages (legacy data) first, then the
 * published CMS content at its WordPress URL (/{slug}/). CMS pages render on
 * first request and are cached; SEO Admin refreshes them on every save.
 */
export const revalidate = 3600;

/** /{slug}/ for a route param (params can arrive URL-encoded). */
function cmsPath(param: string): string {
  let slug = param;
  try {
    slug = decodeURIComponent(param);
  } catch {
    /* keep it as it came */
  }
  return `/${slug}/`;
}

export function generateStaticParams() {
  const slugs = getAllSlugs().filter((s) => s !== "home");
  return slugs.map((slug) => ({
    city: slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ city: string }>;
}): Promise<Metadata> {
  const { city } = await params;
  const content = getParsedContent(city);

  if (!content) {
    const post = await getPublicPost(cmsPath(city));
    if (post) return post.metadata;
    return {
      title: "Immigration Agent Near Me",
      description: "Find a local immigration agent in Australia.",
    };
  }

  return {
    title: content.meta.title,
    description: content.meta.description,
    keywords: content.meta.focusKeyword,
    alternates: {
      canonical: `https://immigrationagentnearme.com/${city}`,
    },
    openGraph: {
      title: content.meta.title,
      description: content.meta.description,
      url: `https://immigrationagentnearme.com/${city}`,
      locale: "en_AU",
      type: "website",
    },
  };
}

export default async function CityPage({
  params,
}: {
  params: Promise<{ city: string }>;
}) {
  const { city } = await params;
  const content = getParsedContent(city);

  if (!content) {
    const post = await getPublicPost(cmsPath(city));
    if (!post) notFound();
    return <CmsPublicPost post={post} />;
  }

  const cityName = city
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(generateLocalBusinessSchema(city, content)),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(generateBreadcrumbSchema(city)),
          }}
        />
        {content.faq && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(generateFAQSchema(content.faq)),
            }}
          />
        )}

        <Hero
          city={{
            name: cityName,
            state: "AU",
            h1: content.hero.h1,
            intro: content.hero.subheadline,
            slug: city,
          }}
        />

        <section className="py-14 md:py-16 bg-white">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            {content.intro && <TextRenderer content={content.intro} />}
            {content.services && <TextRenderer content={content.services} />}
          </div>
        </section>

        <section className="py-14 md:py-16 bg-white border-t border-gray-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <TextRenderer content={content.whyChooseUs} />
          </div>
        </section>

        {content.localKnowledge && (
          <section className="py-14 md:py-16 bg-white border-t border-gray-200">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
              <TextRenderer content={content.localKnowledge} />
            </div>
          </section>
        )}

        <section className="py-14 md:py-16 bg-white border-t border-gray-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <TextRenderer content={content.howItWorks} />
          </div>
        </section>

        <section className="py-14 md:py-16 bg-white border-t border-gray-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <TextRenderer content={content.testimonials} />
          </div>
        </section>

        <VisaServicesGrid />

        {content.faq && <FAQ faqString={content.faq} cityName={cityName} />}
      </main>
      <Footer />
    </div>
  );
}
