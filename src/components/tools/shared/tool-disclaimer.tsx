"use client";

import React from "react";
import { Info } from "lucide-react";

interface ToolDisclaimerProps {
  customText?: string;
  extraClause?: string;
}

export function ToolDisclaimer({
  customText = "This is an indicative guide only, not a formal migration assessment, and it doesn’t guarantee any outcome — only the Department of Home Affairs approves a visa application. Book a consultation for a full assessment tailored to your circumstances.",
  extraClause,
}: ToolDisclaimerProps) {
  return (
    <div className="bg-white border border-[#012269]/30 border-l-4 border-l-[#E40229] rounded-md p-4 sm:p-5 flex gap-3.5 items-start mt-6 text-left">
      <Info className="w-5 h-5 text-[#012269] shrink-0 mt-0.5" />
      <div className="text-xs text-black leading-relaxed space-y-1">
        <p>
          <strong className="text-[#012269]">Mandatory Disclaimer:</strong> {customText}
        </p>
        {extraClause && (
          <p className="font-semibold text-[#012269]">{extraClause}</p>
        )}
      </div>
    </div>
  );
}
