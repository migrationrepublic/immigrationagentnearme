"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Calculator,
  ClipboardCheck,
  MessageSquareQuote,
  ArrowRight,
  Building2,
  Receipt,
  User,
  Plane,
  GraduationCap,
  Briefcase,
  Users,
  Route,
  CalendarClock,
} from "lucide-react";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Breadcrumbs from "@/components/website/Breadcrumbs";

type ToolCategory = "All" | "Visa Finders" | "Points & Eligibility" | "Employers & Costs";

interface ToolItem {
  id: string;
  title: string;
  badge: string;
  category: Exclude<ToolCategory, "All">;
  description: string;
  icon: React.ReactNode;
  href: string;
}

const TOOLS: ToolItem[] = [
  {
    id: "pr-calculator",
    title: "PR Score Calculator",
    badge: "Skilled Migration",
    category: "Points & Eligibility",
    description:
      "Calculate your points for Skilled Migration visas (Subclasses 189, 190, and 491).",
    icon: <Calculator className="w-5 h-5" />,
    href: "/tools/pr-calculator",
  },
  {
    id: "eligibility-checker",
    title: "General Eligibility Checker",
    badge: "Quick Assessment",
    category: "Points & Eligibility",
    description:
      "Check whether you meet core threshold criteria for Australian skilled or family migration.",
    icon: <ClipboardCheck className="w-5 h-5" />,
    href: "/tools/eligibility-checker",
  },
  {
    id: "visa-quiz",
    title: "Visa Suggestion Quiz",
    badge: "Interactive Quiz",
    category: "Points & Eligibility",
    description:
      "Not sure which visa subclass fits your profile? Complete our guided quiz to narrow down options.",
    icon: <MessageSquareQuote className="w-5 h-5" />,
    href: "/tools/visa-quiz",
  },
  {
    id: "subclass-482-checker",
    title: "Subclass 482 Eligibility",
    badge: "Skills in Demand",
    category: "Points & Eligibility",
    description:
      "Review candidate eligibility criteria for the Subclass 482 Skills in Demand employer visa.",
    icon: <ClipboardCheck className="w-5 h-5" />,
    href: "/tools/subclass-482-checker",
  },
  {
    id: "visit-visa-finder",
    title: "Visit & Tourism Visa Finder",
    badge: "Visa Finder",
    category: "Visa Finders",
    description:
      "Holiday, family visit, business visitor, or working holiday? Explore visitor visa pathways.",
    icon: <Plane className="w-5 h-5" />,
    href: "/tools/visit-visa-finder",
  },
  {
    id: "study-visa-finder",
    title: "Study Visa Finder",
    badge: "Visa Finder",
    category: "Visa Finders",
    description:
      "Student, Student Guardian, or Training visa? Compare Australian study visa options.",
    icon: <GraduationCap className="w-5 h-5" />,
    href: "/tools/study-visa-finder",
  },
  {
    id: "work-visa-finder",
    title: "Work Visa Finder",
    badge: "Visa Finder",
    category: "Visa Finders",
    description:
      "Skilled, employer-sponsored, graduate, or working holiday? Explore work visa routes.",
    icon: <Briefcase className="w-5 h-5" />,
    href: "/tools/work-visa-finder",
  },
  {
    id: "join-family-visa-finder",
    title: "Join Family Visa Finder",
    badge: "Visa Finder",
    category: "Visa Finders",
    description:
      "Partner, parent, child, carer, or remaining relative? See family migration pathways.",
    icon: <Users className="w-5 h-5" />,
    href: "/tools/join-family-visa-finder",
  },
  {
    id: "pr-pathway-explorer",
    title: "PR Pathway Explorer",
    badge: "Permanent Residence",
    category: "Visa Finders",
    description:
      "Compare skilled, employer, family, and talent routes toward Australian permanent residency.",
    icon: <Route className="w-5 h-5" />,
    href: "/tools/pr-pathway-explorer",
  },
  {
    id: "stay-longer-planner",
    title: "Stay Longer Planner",
    badge: "Visa Expiry",
    category: "Visa Finders",
    description:
      "Check remaining visa days and generate a practical checklist before your current visa expires.",
    icon: <CalendarClock className="w-5 h-5" />,
    href: "/tools/stay-longer-planner",
  },
  {
    id: "business-sponsor-checker",
    title: "Can My Business Sponsor?",
    badge: "For Employers",
    category: "Employers & Costs",
    description:
      "Assess business eligibility to sponsor overseas skilled workers under Subclasses 482, 186, and 494.",
    icon: <Building2 className="w-5 h-5" />,
    href: "/tools/business-sponsor-checker",
  },
  {
    id: "sponsorship-cost-estimator",
    title: "Sponsorship Cost Estimator",
    badge: "Government Fees",
    category: "Employers & Costs",
    description:
      "Estimate itemised statutory government charges, nomination fees, SAF levies, and VACs.",
    icon: <Receipt className="w-5 h-5" />,
    href: "/tools/sponsorship-cost-estimator",
  },
  {
    id: "applicant-cost-calculator",
    title: "Applicant Cost Calculator",
    badge: "Visa Charges",
    category: "Employers & Costs",
    description:
      "Calculate Visa Application Charges (VAC) for primary applicants and accompanying family members.",
    icon: <User className="w-5 h-5" />,
    href: "/tools/applicant-cost-calculator",
  },
];

const CATEGORIES: ToolCategory[] = [
  "All",
  "Points & Eligibility",
  "Visa Finders",
  "Employers & Costs",
];

export default function ToolsDirectoryPage() {
  const [activeCategory, setActiveCategory] = useState<ToolCategory>("All");

  const filteredTools =
    activeCategory === "All"
      ? TOOLS
      : TOOLS.filter((t) => t.category === activeCategory);

  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans" suppressHydrationWarning>
      <Navbar />

      <main className="flex-grow">
        {/* Header */}
        <section className="bg-white border-b border-gray-200 pt-10 pb-14 md:pt-12 md:pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-6">
              <Breadcrumbs slug="tools" />
            </div>

            <div className="max-w-3xl space-y-5">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229]">
                Self-Serve Migration Calculators
              </p>
              <h1 className="text-4xl sm:text-5xl font-extrabold text-[#012269] tracking-[-0.03em] leading-[1.08]">
                AUSTRALIAN MIGRATION <span className="text-[#E40229]">TOOLS</span> &amp; CALCULATORS
              </h1>
              <div className="flex items-center" aria-hidden="true">
                <span className="w-10 h-1 bg-[#E40229]" />
                <span className="w-10 h-1 bg-[#012269]" />
                <span className="w-10 h-1 bg-[#E40229]" />
              </div>
            </div>

            {/* Filter Bar */}
            <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Tool categories">
              {CATEGORIES.map((category) => {
                const selected = activeCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveCategory(category)}
                    className={`px-4 py-2 text-xs sm:text-sm cursor-pointer ${
                      selected
                        ? "btn-navy-glass"
                        : "btn-outline-glass"
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Tools Architectural Grid */}
        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-3">
              {filteredTools.map((tool, index) => (
                <Link
                  key={tool.id}
                  href={tool.href}
                  className="card-glass group relative border rounded-md pt-8 pb-6 px-6 hover:border-[#012269] transition-all flex flex-col justify-between"
                >
                  <div className="absolute -top-3.5 left-5">
                    <span className="bg-[#012269] group-hover:bg-[#E40229] text-white text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-sm transition-colors">
                      {tool.badge}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className="icon-navy-glass w-10 h-10">
                        {tool.icon}
                      </div>
                      <span className="text-xs font-extrabold text-[#E40229] tabular-nums">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                    </div>

                    <h2 className="text-xl font-extrabold text-[#012269] mb-2 group-hover:text-[#E40229] transition-colors">
                      {tool.title}
                    </h2>
                    <p className="text-sm text-black leading-relaxed mb-6">
                      {tool.description}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#012269]/12 flex items-center justify-between text-xs font-bold text-[#012269] group-hover:text-[#E40229]">
                    <span>Launch Calculator</span>
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </Link>
              ))}
            </div>

            {/* Formal Assessment Callout */}
            <div className="mt-16 card-glass border-t-2 border-t-[#E40229] border-x border-b p-6 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E40229]">
                  Need Formal Legal Advice?
                </p>
                <h2 className="text-2xl font-extrabold text-[#012269]">
                  Book a One-on-One Assessment With a MARA Agent
                </h2>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 shrink-0 w-full lg:w-auto">
                <Link
                  href="/book-consultation"
                  className="btn-red-glass inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm whitespace-nowrap"
                >
                  Book Consultation <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/contact"
                  className="btn-outline-glass inline-flex items-center justify-center px-6 py-3.5 text-sm whitespace-nowrap"
                >
                  Contact Us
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
