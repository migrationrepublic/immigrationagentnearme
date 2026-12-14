"use client";

import React from "react";
import { ToolNavbar } from "./tool-navbar";

interface ToolHeaderProps {
  title: string;
  description: string;
  badge?: string;
  hideNav?: boolean;
}

export function ToolHeader({
  title,
  description,
  badge,
  hideNav = false,
}: ToolHeaderProps) {
  return (
    <>
      {!hideNav && <ToolNavbar />}

      <div className="pt-8 pb-6 text-center max-w-3xl mx-auto px-4">
        {badge && (
          <p className="text-xs uppercase tracking-widest font-bold text-[#E40229] mb-2">
            {badge}
          </p>
        )}

        <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-[#012269] tracking-tight mb-2 leading-tight">
          {title}
        </h1>

        <p className="text-sm sm:text-base text-black leading-relaxed max-w-2xl mx-auto">
          {description}
        </p>
      </div>
    </>
  );
}
