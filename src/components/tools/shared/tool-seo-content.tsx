import Link from "next/link";
import { SITE_URL, TOOL_SEO } from "@/modules/immigration-tools/seo-data";

export function ToolSeoContent({
  slug,
  children,
}: {
  slug: string;
  children: React.ReactNode;
}) {
  const t = TOOL_SEO[slug];
  const url = `${SITE_URL}/tools/${slug}`;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: t.keyword,
      url,
      description: t.metaDescription,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      offers: { "@type": "Offer", price: "0", priceCurrency: "AUD" },
      publisher: { "@type": "Organization", name: "Migration Republic", url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: t.faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Tools", item: `${SITE_URL}/tools` },
        { "@type": "ListItem", position: 3, name: t.keyword, item: url },
      ],
    },
  ];

  return (
    <>
      {children}

      <section className="bg-white border-t border-gray-200 py-10 sm:py-14" aria-label={`About the ${t.keyword}`}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-10">
          <div>
            <h2 className="text-lg sm:text-2xl font-extrabold text-[#012269] mb-3">
              About the {t.keyword}
            </h2>
            <div className="space-y-3 text-sm sm:text-base text-black leading-relaxed">
              {t.intro.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-lg sm:text-2xl font-extrabold text-[#012269] mb-4">
              {t.howToTitle}
            </h2>
            <ol className="space-y-3">
              {t.steps.map((s, i) => (
                <li key={s.name} className="flex gap-3">
                  <span className="icon-navy-glass shrink-0 w-7 h-7 text-xs font-bold">
                    {i + 1}
                  </span>
                  <p className="text-sm sm:text-base text-black leading-relaxed">
                    <strong className="text-[#012269]">{s.name}.</strong> {s.text}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h2 className="text-lg sm:text-2xl font-extrabold text-[#012269] mb-4">
              {t.keyword} FAQs
            </h2>
            <div className="space-y-4">
              {t.faqs.map((f) => (
                <div key={f.q} className="border-b border-gray-200 pb-4">
                  <h3 className="text-sm sm:text-base font-bold text-[#012269] mb-1">{f.q}</h3>
                  <p className="text-sm sm:text-base text-black leading-relaxed">{f.a}</p>
                </div>
              ))}
            </div>
          </div>

          <p className="text-sm text-black">
            Looking for more?{" "}
            <Link href="/tools" className="font-semibold text-[#012269] underline hover:text-[#E40229]">
              Browse all migration tools
            </Link>{" "}
            or{" "}
            <Link href="/book-consultation" className="font-semibold text-[#E40229] underline">
              book a consultation
            </Link>{" "}
            with a MARA registered migration agent.
          </p>
        </div>
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </>
  );
}
