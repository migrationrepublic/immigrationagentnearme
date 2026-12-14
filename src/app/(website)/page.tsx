import Link from "next/link";
import { ArrowRight, Calculator, ClipboardCheck, MessageSquareQuote, Building2 } from "lucide-react";
import { getParsedContent } from "@/modules/cms/legacy/get-content";
import Navbar from "@/components/website/Navbar";
import Hero from "@/components/website/Hero";
import FAQ from "@/components/website/FAQ";
import Footer from "@/components/website/Footer";
import Services from "@/components/website/Services";
import VisaServicesGrid from "@/components/website/VisaServicesGrid";
import {
  generateLocalBusinessSchema,
  generateFAQSchema,
  generateBreadcrumbSchema,
} from "@/modules/seo/json-ld";

export async function generateMetadata() {
  const data = getParsedContent("home");
  return {
    title: data?.meta.title || "Immigration Agent Near Me | Migration Republic",
    description:
      data?.meta.description || "Find a MARA registered immigration agent in Australia.",
    keywords: data?.meta.focusKeyword,
    alternates: {
      canonical: "https://immigrationagentnearme.com/",
    },
    openGraph: {
      title: data?.meta.title,
      description: data?.meta.description,
      url: "https://immigrationagentnearme.com/",
      locale: "en_AU",
      type: "website",
    },
  };
}

const FEATURED_TOOLS = [
  {
    title: "PR Points Calculator",
    category: "Skilled Migration",
    description: "Calculate your Subclass 189, 190, and 491 points score against current criteria.",
    href: "/tools/pr-calculator",
    icon: Calculator,
  },
  {
    title: "Visa Suggestion Quiz",
    category: "Pathway Finder",
    description: "Answer a few structured questions to identify Australian visa subclasses to explore.",
    href: "/tools/visa-quiz",
    icon: MessageSquareQuote,
  },
  {
    title: "Subclass 482 Checker",
    category: "Employer Sponsored",
    description: "Check core eligibility criteria for the Skills in Demand (Subclass 482) visa.",
    href: "/tools/subclass-482-checker",
    icon: ClipboardCheck,
  },
  {
    title: "Business Sponsor Checker",
    category: "For Employers",
    description: "Assess whether your Australian business meets Standard Business Sponsorship requirements.",
    href: "/tools/business-sponsor-checker",
    icon: Building2,
  },
];

const TESTIMONIALS = [
  {
    quote:
      "They made our partner visa process clear and structured from day one. Every document was checked before lodgement.",
    author: "David & Sarah",
    location: "Sydney, NSW",
  },
  {
    quote:
      "Professional and responsive. My Subclass 190 nomination and visa application were handled thoroughly without delays.",
    author: "Anjali R.",
    location: "Melbourne, VIC",
  },
  {
    quote:
      "As an employer in Brisbane, we needed reliable guidance on sponsorship obligations. Migration Republic delivered clear results.",
    author: "Mark T.",
    location: "Brisbane, QLD",
  },
];

export default function Home() {
  const content = getParsedContent("home");

  if (!content) return null;

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />
      <main className="flex-grow">
        {/* Structured Data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(generateLocalBusinessSchema("home", content)),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(generateBreadcrumbSchema("home")),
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

        {/* 1. Hero */}
        <Hero
          city={{
            name: "Australia",
            state: "AU",
            h1: content.hero.h1,
            intro: content.hero.intro,
            slug: "home",
            cta1: content.hero.cta1,
            cta2: content.hero.cta2,
            badges: content.hero.badges,
          }}
        />

        {/* Visa Services */}
        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-10 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                Core Legal Services
              </p>
              <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
                AUSTRALIAN <span className="text-[#E40229]">VISA SERVICES</span> WE ASSIST WITH
              </h2>
              <div className="flex items-center pt-1" aria-hidden="true">
                <span className="w-9 h-1 bg-[#E40229]" />
                <span className="w-9 h-1 bg-[#012269]" />
                <span className="w-9 h-1 bg-[#E40229]" />
              </div>
            </div>
            {content.services && <Services content={content.services} />}
          </div>
        </section>

        {/* Interactive Migration Tools Band */}
        <section className="py-16 md:py-20 bg-white border-t border-[#012269]/15">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div className="max-w-2xl space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                  Self-Serve Migration Tools
                </p>
                <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
                  FREE VISA <span className="text-[#E40229]">CALCULATORS</span> & CHECKERS
                </h2>
                <div className="flex items-center pt-1" aria-hidden="true">
                  <span className="w-9 h-1 bg-[#E40229]" />
                  <span className="w-9 h-1 bg-[#012269]" />
                  <span className="w-9 h-1 bg-[#E40229]" />
                </div>
              </div>
              <Link
                href="/tools"
                className="btn-navy-glass inline-flex items-center gap-2 px-6 py-3.5 text-sm self-start md:self-auto"
              >
                View All 13 Tools <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-3">
              {FEATURED_TOOLS.map((tool, index) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className="card-glass group relative border rounded-md pt-8 pb-6 px-6 hover:border-[#012269] transition-all flex flex-col justify-between"
                  >
                    <div className="absolute -top-3.5 left-5">
                      <span className="bg-[#012269] group-hover:bg-[#E40229] text-white text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-sm transition-colors">
                        {tool.category}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div className="icon-navy-glass w-10 h-10">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs font-extrabold text-[#E40229] tabular-nums">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </div>
                      <h3 className="text-lg font-extrabold text-[#012269] mb-2 group-hover:text-[#E40229] transition-colors">
                        {tool.title}
                      </h3>
                      <p className="text-sm text-black leading-relaxed">
                        {tool.description}
                      </p>
                    </div>
                    <div className="mt-6 pt-4 border-t border-[#012269]/12 flex items-center justify-between text-xs font-bold text-[#012269] group-hover:text-[#E40229]">
                      <span>Open Calculator</span>
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Specialist Subclasses */}
        <VisaServicesGrid />

        {/* Client Testimonials */}
        <section className="py-16 md:py-20 bg-white border-t border-[#012269]/15">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-10 space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                Client Feedback
              </p>
              <h2 className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-[-0.025em]">
                WHAT OUR <span className="text-[#E40229]">CLIENTS</span> SAY
              </h2>
              <div className="flex items-center pt-1" aria-hidden="true">
                <span className="w-9 h-1 bg-[#E40229]" />
                <span className="w-9 h-1 bg-[#012269]" />
                <span className="w-9 h-1 bg-[#E40229]" />
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-6 pt-3">
              {TESTIMONIALS.map((item, idx) => (
                <blockquote
                  key={idx}
                  className="card-glass relative border rounded-md pt-8 pb-6 px-6 sm:px-7 flex flex-col justify-between"
                >
                  <div className="absolute -top-3.5 left-6">
                    <span className="bg-[#012269] text-white text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-sm">
                      Client {String(idx + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base text-black leading-[1.7] mb-6">
                    &ldquo;{item.quote}&rdquo;
                  </p>
                  <footer className="pt-4 border-t border-[#012269]/12 flex items-center justify-between">
                    <p className="text-sm font-extrabold text-[#012269]">{item.author}</p>
                    <p className="text-xs font-bold text-[#E40229]">{item.location}</p>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        {content.faq && <FAQ faqString={content.faq} />}

        {/* Consultation Callout (Inspired by Instagram CTA Footer) */}
        <section className="py-16 md:py-20 bg-white border-t border-[#012269]/15">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
            <div className="relative card-glass border rounded-md pt-10 pb-9 px-6 sm:px-12 text-center space-y-5">
              <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                <span className="brand-tab-pill whitespace-nowrap">
                  Speak With A Registered Agent
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#012269] tracking-[-0.025em]">
                GET THE PAPERWORK <span className="text-[#E40229]">ALIGNED</span> BEFORE YOU LODGE
              </h2>

              <div className="flex items-center justify-center" aria-hidden="true">
                <span className="w-10 h-1 bg-[#E40229]" />
                <span className="w-10 h-1 bg-[#012269]" />
                <span className="w-10 h-1 bg-[#E40229]" />
              </div>

              <div className="pt-2 flex flex-col sm:flex-row justify-center gap-3.5">
                <Link
                  href="/book-consultation"
                  className="btn-red-glass inline-flex items-center justify-center gap-2 px-8 py-4 text-sm sm:text-base"
                >
                  Book Consultation <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/contact"
                  className="btn-outline-glass inline-flex items-center justify-center px-8 py-4 text-sm sm:text-base"
                >
                  Contact Us Today
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
