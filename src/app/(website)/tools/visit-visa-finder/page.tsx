"use client";

import { ToolHeader } from "@/components/tools/shared/tool-header";
import { TOOL_SEO } from "@/modules/immigration-tools/seo-data";
import { VisaFinder } from "@/components/tools/visa-finder/visa-finder";

export default function VisitVisaFinderPage() {
  return (
    <div className="bg-slate-50/50 pb-8 sm:pb-10" suppressHydrationWarning>
      <ToolHeader
        badge="Visit & Tourism Visa Finder"
        title={TOOL_SEO["visit-visa-finder"].h1}
        description={TOOL_SEO["visit-visa-finder"].tagline}
      />
      <VisaFinder tool="visit" />
    </div>
  );
}
