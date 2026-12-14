import React from "react";
import { EXTERNAL_LINKS, INTERNAL_LINKS } from "@/config/links";

interface TextRendererProps {
  content: string;
}

const LINK_MAP: Record<string, string> = {
  "Migration Republic": EXTERNAL_LINKS.migrationRepublic,
  "Subclass 482": EXTERNAL_LINKS.subclass482,
  "Subclass 186": EXTERNAL_LINKS.subclass186,
  "Subclass 494": EXTERNAL_LINKS.subclass494,
  "Subclass 189": EXTERNAL_LINKS.subclass189,
  "Subclass 190": EXTERNAL_LINKS.subclass190,
  "Subclass 403": EXTERNAL_LINKS.subclass403,
  "Subclass 870": EXTERNAL_LINKS.subclass870,
  "Subclass 820": EXTERNAL_LINKS.subclass820_801,
  "Subclass 801": EXTERNAL_LINKS.subclass820_801,
  "Subclass 300": EXTERNAL_LINKS.subclass300,
  "Subclass 309": EXTERNAL_LINKS.subclass309_100,
  "Subclass 100": EXTERNAL_LINKS.subclass309_100,
  "Subclass 200": EXTERNAL_LINKS.subclass200,
  "Subclass 201": EXTERNAL_LINKS.subclass201,
  "Aged Parent Visa": EXTERNAL_LINKS.agedParent804,
  "804 Visa": EXTERNAL_LINKS.agedParent804,
  "Australia Training Visa": EXTERNAL_LINKS.australiaTrainingVisa,
  Sydney: INTERNAL_LINKS.sydney,
  Melbourne: INTERNAL_LINKS.melbourne,
  Brisbane: INTERNAL_LINKS.brisbane,
  Perth: INTERNAL_LINKS.perth,
  Adelaide: INTERNAL_LINKS.adelaide,
  "Gold Coast": INTERNAL_LINKS.goldCoast,
  Canberra: INTERNAL_LINKS.canberra,
};

function linkify(text: string): string {
  let linkified = text;
  const keys = Object.keys(LINK_MAP).sort((a, b) => b.length - a.length);

  keys.forEach((key) => {
    const url = LINK_MAP[key];
    const isExternal = url.startsWith("http") && !url.includes("immigrationagentnearme.com");
    const target = isExternal ? 'target="_blank" rel="noopener noreferrer"' : "";
    const className =
      "text-[#E40229] font-semibold underline decoration-[#E40229]/40 underline-offset-4 hover:text-[#012269] transition-colors";
    const regex = new RegExp(`(?<!<a[^>]*>)\\b${key}\\b(?![^<]*</a>)`, "gi");
    linkified = linkified.replace(
      regex,
      (match) => `<a href="${url}" ${target} class="${className}">${match}</a>`
    );
  });

  return linkified;
}

export default function TextRenderer({ content }: TextRendererProps) {
  if (!content) return null;

  const blocks = content.split("\n\n").filter((b) => b.trim() !== "");

  return (
    <div className="space-y-6 text-black text-base leading-relaxed">
      {blocks.map((block, index) => {
        const text = block.trim();

        if (text.startsWith("H1: ") || text.startsWith("Headline: ")) {
          return (
            <h1
              key={index}
              className="text-3xl md:text-4xl font-extrabold text-[#012269] tracking-tight leading-tight mt-8 mb-4"
            >
              {text.replace(/^(H1:|Headline:|Heading:)\s*/i, "")}
            </h1>
          );
        }

        if (text.startsWith("H2: ") || text.startsWith("Heading: ")) {
          return (
            <h2
              key={index}
              className="text-2xl md:text-3xl font-extrabold text-[#012269] tracking-tight border-l-4 border-[#E40229] pl-4 mt-10 mb-4"
            >
              {text.replace(/^(H2:|Heading:)\s*/i, "")}
            </h2>
          );
        }

        if (text.startsWith("H3: ") || text.startsWith("Subheading: ")) {
          return (
            <h3
              key={index}
              className="text-lg sm:text-xl font-bold text-[#E40229] mt-6 mb-2"
            >
              {text.replace(/^(H3:|Subheading:)\s*/i, "")}
            </h3>
          );
        }

        if (text.startsWith("---") && text.endsWith("---")) {
          return (
            <div key={index} className="border-t border-gray-200 pt-6 mt-8">
              <p className="text-xs font-bold tracking-widest text-[#E40229] uppercase">
                {text.replace(/-/g, "").trim()}
              </p>
            </div>
          );
        }

        if (text.startsWith("- ")) {
          const items = text.split("\n").filter((item) => item.trim() !== "");
          return (
            <ul key={index} className="space-y-3 border border-gray-200 rounded-md p-6 bg-white">
              {items.map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-black">
                  <span className="text-[#E40229] font-bold mt-0.5 shrink-0">—</span>
                  <span
                    className="flex-grow"
                    dangerouslySetInnerHTML={{ __html: linkify(item.replace(/^- /, "")) }}
                  />
                </li>
              ))}
            </ul>
          );
        }

        if (text.startsWith("Q: ")) {
          const lines = text.split("\n");
          const q = lines[0].replace("Q: ", "");
          const a = lines.slice(1).join(" ").replace("A: ", "");
          return (
            <div key={index} className="border border-gray-200 rounded-md p-6 bg-white">
              <h4 className="text-lg font-bold text-[#012269] mb-2">
                <span className="text-[#E40229] mr-2">Q.</span>
                {q}
              </h4>
              <p
                className="text-black leading-relaxed"
                dangerouslySetInnerHTML={{ __html: linkify(a) }}
              />
            </div>
          );
        }

        return (
          <p
            key={index}
            className="text-black leading-relaxed"
            dangerouslySetInnerHTML={{ __html: linkify(text) }}
          />
        );
      })}
    </div>
  );
}
