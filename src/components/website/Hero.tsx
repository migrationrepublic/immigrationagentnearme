import Link from "next/link";
import { ArrowRight, ArrowUpRight, Briefcase, Plane, Heart, GraduationCap } from "lucide-react";
import Breadcrumbs from "./Breadcrumbs";

interface HeroProps {
  city?: {
    name: string;
    state: string;
    h1: string;
    intro?: string;
    slug: string;
    cta1?: string;
    cta2?: string;
    badges?: string[];
  };
}

const PATHWAY_INDEX = [
  {
    code: "01",
    category: "Skilled Migration",
    subclasses: "Subclasses 189 · 190 · 491 — Points-tested permanent & regional visas.",
    href: "/tools/pr-calculator",
    action: "PR Calculator",
    icon: Plane,
  },
  {
    code: "02",
    category: "Employer Sponsored",
    subclasses: "Subclasses 482 · 186 · 494 — Business sponsorship & nominations.",
    href: "/tools/subclass-482-checker",
    action: "482 Checker",
    icon: Briefcase,
  },
  {
    code: "03",
    category: "Partner & Family",
    subclasses: "Subclasses 820 · 801 · 309 — Onshore & offshore partner pathways.",
    href: "/tools/join-family-visa-finder",
    action: "Family Finder",
    icon: Heart,
  },
  {
    code: "04",
    category: "Student & Graduate",
    subclasses: "Subclasses 500 · 485 · 407 — Study, training & post-study transitions.",
    href: "/tools/study-visa-finder",
    action: "Study Finder",
    icon: GraduationCap,
  },
];

export default function Hero({ city }: HeroProps = {}) {
  const isHome = !city || city.slug === "home";

  const renderHeadline = () => {
    if (city?.h1 && !isHome) {
      return city.h1;
    }
    return (
      <>
        Yes We Provide
        <br />
        Migration And Visa
        <br />
        Solutions
      </>
    );
  };

  return (
    <section className="bg-white border-b border-[#012269]/15 py-14 md:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {!isHome && city?.slug && (
          <div className="mb-6">
            <Breadcrumbs slug={city.slug} />
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Column */}
          <div className="lg:col-span-6 space-y-5">
            <h1 className="font-sans font-semibold text-[#012269] text-[38px] leading-[48px] tracking-[-2.2px] sm:text-[48px] sm:leading-[62px] sm:tracking-[-3.1px] lg:text-[60px] lg:leading-[78px] lg:tracking-[-4.08px]">
              {renderHeadline()}
            </h1>

            <p className="text-sm sm:text-base font-bold text-[#E40229] tracking-tight">
              {city?.name && city.name !== "Australia"
                ? `MARA Registered Agents · ${city.name}`
                : "Registered Migration Agent, Australia-based"}
            </p>

            {/* Signature Tri-Color Segmented Rule */}
            <div className="flex items-center" aria-hidden="true">
              <span className="w-10 h-1 bg-[#E40229]" />
              <span className="w-10 h-1 bg-[#012269]" />
              <span className="w-10 h-1 bg-[#E40229]" />
            </div>

            <p className="text-base sm:text-lg text-black leading-[1.7] max-w-xl">
              {!isHome && city?.intro
                ? city.intro
                : "Registered Migration Agent helping in employer sponsored visas, skilled workers, families and Australian employers with, skilled migration, partner visas, student visas, permanent residency and visa appeals."}
            </p>

            <div className="pt-2">
              <Link
                href="/book-consultation"
                className="btn-red-glass inline-flex items-center justify-center gap-2.5 px-8 py-4 text-sm sm:text-base"
              >
                Book Consultation
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Right Column: Signature "KEY POINTS" Card Style from Brand Posts */}
          <div className="lg:col-span-6 pt-4">
            <div className="relative card-glass border rounded-md pt-8 pb-6 px-6 sm:px-7">
              {/* Straddling Top Navy Pill Tab */}
              <div className="absolute -top-4 left-1/2 -translate-x-1/2">
                <span className="brand-tab-pill whitespace-nowrap">
                  Key Visa Pathways
                </span>
              </div>

              <div className="divide-y divide-[#012269]/12">
                {PATHWAY_INDEX.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.code}
                      href={item.href}
                      className="group py-4 flex items-center gap-4 hover:bg-white/80 transition-colors"
                    >
                      {/* Glass-Shined Navy Square Icon Tile */}
                      <div className="icon-navy-glass w-11 h-11 shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>

                      {/* Vertical Hairline Divider + Content */}
                      <div className="pl-4 border-l border-[#012269]/20 flex-grow flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm sm:text-base font-extrabold text-[#012269] group-hover:text-[#E40229] transition-colors">
                            {item.category}
                          </p>
                          <p className="text-xs sm:text-sm text-black mt-0.5 leading-snug">
                            {item.subclasses}
                          </p>
                        </div>
                        <span className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-[#012269] group-hover:text-[#E40229] shrink-0">
                          {item.action}
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Navy Pill Banner Strip matching Instagram post footer */}
              <div className="mt-5 pt-4 border-t border-[#012269]/15 flex flex-col sm:flex-row items-center justify-between gap-3">
                <span className="btn-navy-glass text-xs px-4 py-1.5">
                  Get your paperwork aligned before you lodge.
                </span>
                <Link
                  href="/book-consultation"
                  className="text-xs font-extrabold uppercase tracking-wider text-[#E40229] hover:text-[#012269] whitespace-nowrap"
                >
                  Book Now →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
