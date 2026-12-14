"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Calendar } from "lucide-react";

export const TOOLS_NAV_ITEMS = [
  { name: "All Tools", href: "/tools" },
  { name: "Visit Finder", href: "/tools/visit-visa-finder" },
  { name: "Study Finder", href: "/tools/study-visa-finder" },
  { name: "Work Finder", href: "/tools/work-visa-finder" },
  { name: "Family Finder", href: "/tools/join-family-visa-finder" },
  { name: "PR Pathways", href: "/tools/pr-pathway-explorer" },
  { name: "Stay Longer", href: "/tools/stay-longer-planner" },
  { name: "Business Sponsor", href: "/tools/business-sponsor-checker" },
  { name: "Cost Estimator", href: "/tools/sponsorship-cost-estimator" },
  { name: "Applicant Cost", href: "/tools/applicant-cost-calculator" },
  { name: "482 Checker", href: "/tools/subclass-482-checker" },
  { name: "PR Calculator", href: "/tools/pr-calculator" },
  { name: "Eligibility", href: "/tools/eligibility-checker" },
  { name: "Visa Quiz", href: "/tools/visa-quiz" },
];

export function ToolNavbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 border-b border-gray-200 gap-4">
          <Link href="/" className="flex items-center shrink-0">
            <Image
              src="/images/logobgre.png"
              alt="Migration Republic"
              width={120}
              height={48}
              className="object-contain h-11 w-auto"
              priority
            />
          </Link>

          <div className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm">
            <Link href="/" className="hidden sm:inline font-semibold text-[#012269] hover:text-[#E40229]">
              Home
            </Link>
            <Link href="/about" className="hidden sm:inline font-semibold text-[#012269] hover:text-[#E40229]">
              About
            </Link>
            <Link href="/tools" className="font-semibold text-[#E40229]">
              Tools
            </Link>
            <Link href="/contact" className="hidden sm:inline font-semibold text-[#012269] hover:text-[#E40229]">
              Contact
            </Link>
            <Link
              href="/book-consultation"
              className="btn-red-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Book Consultation</span>
            </Link>
          </div>
        </div>

        <nav
          className="flex items-center gap-1.5 overflow-x-auto py-2 text-xs sm:text-sm [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Migration tools switcher"
        >
          {TOOLS_NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-1.5 rounded-md font-semibold whitespace-nowrap transition-colors shrink-0 border ${
                  isActive
                    ? "bg-[#012269] text-white border-[#012269]"
                    : "bg-white text-black border-gray-200 hover:border-[#012269] hover:text-[#012269]"
                }`}
              >
                {item.name}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
