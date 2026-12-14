import React from "react";
import Navbar from "@/components/website/Navbar";
import Footer from "@/components/website/Footer";
import Breadcrumbs from "@/components/website/Breadcrumbs";
import { visaCategories } from "@/modules/cms/legacy/visa-data";
import { ExternalLink, ShieldCheck, Globe, Users, Briefcase, GraduationCap, ArrowRight } from "lucide-react";
import Link from "next/link";

export const metadata = {
  title: "Australian Visa Subclasses | Migration Republic",
  description:
    "Explore Australian visa pathways across skilled migration, employer sponsorship, partner, student, and humanitarian subclasses.",
};

export default function VisasPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-black font-sans">
      <Navbar />

      <main className="flex-grow">
        {/* Header */}
        <section className="bg-white border-b border-gray-200 pt-10 pb-14 md:pt-12 md:pb-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-6">
              <Breadcrumbs slug="visas" />
            </div>
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#E40229] mb-2">
              MARA Registered Expertise · MARN 2518961
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#012269] tracking-tight max-w-3xl">
              Australian Visa Subclasses & Pathways
            </h1>
            <div className="flex items-center mt-4" aria-hidden="true">
              <span className="w-10 h-1 bg-[#E40229]" />
              <span className="w-10 h-1 bg-[#012269]" />
              <span className="w-10 h-1 bg-[#E40229]" />
            </div>
          </div>
        </section>

        {/* Categories Grid */}
        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {visaCategories.map((category, idx) => (
                <div
                  key={idx}
                  className="card-glass border p-6 flex flex-col"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="icon-navy-glass w-10 h-10">
                      {getIconForCategory(category.title)}
                    </div>
                    <span className="text-xs font-bold text-[#E40229]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                  </div>

                  <h2 className="text-xl font-bold text-[#012269] mb-4">
                    {category.title}
                  </h2>

                  <div className="space-y-2.5 flex-grow">
                    {category.links.map((link, lIdx) => (
                      <a
                        key={lIdx}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between p-3 rounded-md border border-gray-200 hover:border-[#012269] transition-colors group"
                      >
                        <span className="text-sm font-medium text-black group-hover:text-[#012269]">
                          {link.name}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#012269] group-hover:text-[#E40229] shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Callout */}
            <div className="mt-14 card-glass border-t-2 border-t-[#E40229] border-x border-b p-8 md:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-[#E40229]">
                  Unsure Which Visa Fits?
                </p>
                <h2 className="text-2xl md:text-3xl font-extrabold text-[#012269]">
                  Get a Tailored Visa Assessment
                </h2>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 shrink-0 w-full lg:w-auto">
                <Link
                  href="/book-consultation"
                  className="btn-red-glass inline-flex items-center justify-center gap-2 px-6 py-3 text-sm"
                >
                  Book Consultation <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/tools/visa-quiz"
                  className="btn-outline-glass inline-flex items-center justify-center px-6 py-3 text-sm"
                >
                  Take Visa Quiz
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

function getIconForCategory(title: string) {
  if (title.includes("Employer")) return <Briefcase className="w-5 h-5" />;
  if (title.includes("Skill")) return <Globe className="w-5 h-5" />;
  if (title.includes("Partner")) return <Users className="w-5 h-5" />;
  if (title.includes("Student")) return <GraduationCap className="w-5 h-5" />;
  return <ShieldCheck className="w-5 h-5" />;
}
