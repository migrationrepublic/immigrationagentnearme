import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface BreadcrumbsProps {
  slug: string;
}

export default function Breadcrumbs({ slug }: BreadcrumbsProps) {
  const isHome = slug === "home";
  const label = slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  return (
    <nav className="flex items-center text-xs font-semibold text-black py-2" aria-label="Breadcrumb">
      <ol className="flex items-center gap-2">
        <li>
          <Link href="/" className="text-[#012269] hover:text-[#E40229] transition-colors">
            Home
          </Link>
        </li>
        {!isHome && (
          <>
            <li className="text-gray-400">
              <ChevronRight className="w-3.5 h-3.5" />
            </li>
            <li className="text-[#E40229]">{label}</li>
          </>
        )}
      </ol>
    </nav>
  );
}
