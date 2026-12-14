import { buildChecklist, type Checklist, type ChecklistInput } from "./rankmath-checks";
import { containsPhrase, densityStatus } from "./keywords";

/**
 * The 100-mark SEO score shown everywhere (spec §8.2).
 * Bump SCORE_VERSION every time a scoring rule changes so stored scores recompute.
 */
export const SCORE_VERSION = 1;

export interface ScoreInput extends ChecklistInput {
  autoSchemaEnabled: boolean;
  brokenLinkCount: number;
  robotsIndex: boolean;
  canonicalUrl: string;
}

export interface ScoreItem {
  id: string;
  label: string;
  earned: number;
  max: number;
}

export interface ScoreCategory {
  key: "basic" | "additional" | "titleReadability" | "contentReadability" | "technical";
  label: string;
  earned: number;
  max: number;
  items: ScoreItem[];
}

export interface ScoreSheet {
  total: number;
  grade: "Excellent" | "Very Good" | "Good" | "Needs Improvement" | "Poor";
  categories: ScoreCategory[];
  checklist: Checklist;
  version: number;
}

export function gradeFor(total: number): ScoreSheet["grade"] {
  if (total >= 90) return "Excellent";
  if (total >= 80) return "Very Good";
  if (total >= 70) return "Good";
  if (total >= 60) return "Needs Improvement";
  return "Poor";
}

const half = (max: number) => Math.round(max / 2);
const item = (id: string, label: string, max: number, level: "full" | "partial" | "none"): ScoreItem => ({
  id,
  label,
  max,
  earned: level === "full" ? max : level === "partial" ? half(max) : 0,
});
const lv = (full: boolean, partial = false): "full" | "partial" | "none" => (full ? "full" : partial ? "partial" : "none");

export function scoreSeo(input: ScoreInput): ScoreSheet {
  const checklist = buildChecklist(input);
  const f = checklist.facts;
  const ok = (id: string) => Object.values(checklist.groups).flat().find((c) => c.id === id)?.status === "pass";
  const kw = f.primary;

  const basic: ScoreItem[] = [
    item("kw_title", "Focus keyword in SEO title", 5, lv(ok("b1"))),
    item("kw_description", "Focus keyword in meta description", 5, lv(ok("b2"))),
    item("kw_url", "Focus keyword in URL", 4, lv(ok("b3"))),
    item("kw_first_paragraph", "Focus keyword in first paragraph", 4, lv((!!kw && containsPhrase(f.firstParagraph, kw)) || ok("b4"))),
    item("kw_content", "Focus keyword in content", 4, lv(ok("b5"))),
    item("kw_subheading", "Focus keyword in an H2/H3", 4, lv(!!kw && f.headings.some((h) => (h.level === 2 || h.level === 3) && containsPhrase(h.text, kw)))),
    item("content_length", "Content length", 4, lv(f.wordCount >= 600, f.wordCount >= 300)),
  ];

  const ds = densityStatus(f.combined.density);
  const anyAlt = f.contentImages.some((i) => i.alt.trim()) || !!(input.featuredImage?.url && input.featuredImage.alt.trim());
  const anyImage = f.contentImages.length > 0 || f.hasFeatured;
  const additional: ScoreItem[] = [
    item("density", "Keyword density", 5, lv(ds === "passed", ds === "needs_improvement")),
    item("kw_image_alt", "Focus keyword in image alt", 4, lv(ok("a2"))),
    item("internal_links", "Internal linking", 5, lv(ok("a7"))),
    item("external_links", "External linking", 5, lv(ok("a5"))),
    item("relevant_images", "Relevant images", 3, lv(anyAlt, anyImage)),
    item("short_url", "Short URL", 3, lv(f.urlLength > 0 && f.urlLength <= 75, f.urlLength > 0 && f.urlLength <= 100)),
    item("kw_unique", "Keyword uniqueness", 5, lv(ok("a8"))),
  ];

  const titleReadability: ScoreItem[] = [
    item("power_word", "Power word", 4, lv(ok("t3"))),
    item("number", "Number", 3, lv(ok("t4"))),
    item("sentiment", "Sentiment", 3, lv(ok("t2"))),
    item("kw_beginning", "Keyword at the beginning", 5, lv(ok("t1"), !!kw && containsPhrase(input.seoTitle, kw))),
  ];

  const subheadings = f.headings.filter((h) => h.level >= 2 && h.level <= 4).length;
  const target = Math.max(2, Math.floor(f.wordCount / 400));
  const structureFull = (subheadings >= target && f.listCount > 0) || f.wordCount < 300 || subheadings >= target + 2;
  const contentReadability: ScoreItem[] = [
    item("toc", "Table of contents", 4, lv(ok("c1"))),
    item("short_paragraphs", "Short paragraphs", 4, lv(ok("c2"))),
    item("media", "Images and video", 4, lv(ok("c3"))),
    item("structure", "Easy-to-read structure", 3, lv(structureFull, subheadings >= 1)),
  ];

  const badMarkup = /<(font|marquee|center)\b/i.test(input.bodyHtml) || /width\s*[:=]\s*"?\s*(\d{4,})\s*px/i.test(input.bodyHtml);
  const canonicalOk = !input.canonicalUrl.trim() || /^https:\/\/[^\s#]+$/i.test(input.canonicalUrl.trim());
  const technical: ScoreItem[] = [
    item("schema", "Appropriate Article schema", 3, lv(input.autoSchemaEnabled)),
    item("mobile", "Mobile-friendly formatting", 2, lv(!badMarkup)),
    item("working_links", "Working links", 2, lv(input.brokenLinkCount === 0)),
    {
      id: "indexability",
      label: "Indexability & canonical",
      max: 3,
      earned: (input.robotsIndex ? 2 : 0) + (canonicalOk ? 1 : 0),
    },
  ];

  let categories: ScoreCategory[] = [
    { key: "basic", label: "Basic SEO", max: 30, items: basic, earned: 0 },
    { key: "additional", label: "Additional SEO", max: 30, items: additional, earned: 0 },
    { key: "titleReadability", label: "Title Readability", max: 15, items: titleReadability, earned: 0 },
    { key: "contentReadability", label: "Content Readability", max: 15, items: contentReadability, earned: 0 },
    { key: "technical", label: "Technical & Linking SEO", max: 10, items: technical, earned: 0 },
  ];

  const empty = f.wordCount === 0 && f.contentImages.length === 0;
  categories = categories.map((c) => {
    const items = empty ? c.items.map((i) => ({ ...i, earned: 0 })) : c.items;
    return { ...c, items, earned: items.reduce((s, i) => s + i.earned, 0) };
  });
  const total = Math.min(100, categories.reduce((s, c) => s + c.earned, 0));
  return { total, grade: gradeFor(total), categories, checklist, version: SCORE_VERSION };
}

/** "Basic SEO: 24/30 · …" — the tooltip under the live score. */
export function scoreTooltip(sheet: ScoreSheet): string {
  return `${sheet.grade} — ` + sheet.categories.map((c) => `${c.label}: ${c.earned}/${c.max}`).join(" · ");
}
