import {
  analyzeKeywordDensities, combinedKeywordDensity, containsPhrase, densityStatus, focusKeywordList,
  keywordNearTitleStart, type KeywordDensity,
} from "./keywords";
import {
  countWords, extractHeadings, extractImages, extractLinks, extractParagraphs, hostOf, slugifyLoose, stripTags, words,
} from "./text";
import type { CheckResult } from "./types";

/** The Rank Math-style checklist (spec §8.1) — exact ids and messages. */

export interface ChecklistInput {
  focusKeyword: string;
  additionalKeywords: readonly string[];
  seoTitle: string;
  metaDescription: string;
  url: string;
  bodyHtml: string;
  keywordUsedBefore: number;
  siteHost: string;
  featuredImage: { url: string; alt: string } | null;
}

export const SENTIMENT_WORDS = [
  "best", "great", "easy", "ultimate", "complete", "essential", "proven", "simple", "free", "top", "worst", "avoid",
  "mistake", "mistakes", "risk", "risks", "fail", "fails", "failed", "failure", "problem", "problems", "hard", "costly",
  "common", "need", "should", "never", "always", "must",
];
export const POWER_WORDS = [
  "complete", "ultimate", "proven", "essential", "guide", "best", "new", "free", "easy", "secret", "fast", "guaranteed",
  "official", "updated", "simple", "top", "step", "powerful", "amazing", "effective",
];

export interface ChecklistFacts {
  keywords: string[];
  primary: string;
  plain: string;
  wordCount: number;
  combined: { occurrences: number; density: number };
  densities: KeywordDensity[];
  headings: { level: number; text: string }[];
  firstParagraph: string;
  hasExternal: boolean;
  hasDofollowExternal: boolean;
  hasInternal: boolean;
  contentImages: { src: string; alt: string }[];
  hasFeatured: boolean;
  hasMedia: boolean;
  urlLength: number;
  hasToc: boolean;
  longParagraph: boolean;
  paragraphCount: number;
  powerWordCount: number;
  listCount: number;
}

export interface Checklist {
  groups: {
    basic: CheckResult[];
    additional: CheckResult[];
    titleReadability: CheckResult[];
    contentReadability: CheckResult[];
  };
  facts: ChecklistFacts;
}

const pass = (id: string, message: string, tip?: string): CheckResult => ({ id, status: "pass", message, tip });
const fail = (id: string, message: string, tip?: string): CheckResult => ({ id, status: "fail", message, tip });
const warn = (id: string, message: string, tip?: string): CheckResult => ({ id, status: "warn", message, tip });
const check = (ok: boolean, id: string, yes: string, no: string, tip?: string) => (ok ? pass(id, yes, tip) : fail(id, no, tip));

function isInternalHref(href: string, siteHost: string): boolean | null {
  const h = href.trim();
  if (!h || h.startsWith("#") || /^(mailto|tel|javascript):/i.test(h)) return null;
  if (h.startsWith("//")) return hostOf(`https:${h}`) === siteHost;
  if (/^https?:\/\//i.test(h)) return hostOf(h) === siteHost;
  return true; // relative
}

export function computeFacts(input: ChecklistInput): ChecklistFacts {
  const keywords = focusKeywordList(input.focusKeyword, input.additionalKeywords);
  const primary = keywords[0] ?? "";
  const plain = stripTags(input.bodyHtml);
  const wordCount = countWords(plain);
  const siteHost = input.siteHost.toLowerCase().replace(/^www\./, "");
  const links = extractLinks(input.bodyHtml);
  let hasExternal = false;
  let hasDofollowExternal = false;
  let hasInternal = false;
  for (const l of links) {
    const internal = isInternalHref(l.href, siteHost);
    if (internal === null) continue;
    if (internal) hasInternal = true;
    else {
      hasExternal = true;
      if (!/\b(nofollow|sponsored|ugc)\b/.test(l.rel)) hasDofollowExternal = true;
    }
  }
  const contentImages = extractImages(input.bodyHtml);
  const hasFeatured = !!input.featuredImage?.url;
  const hasMedia =
    contentImages.length > 0 ||
    /<(video|iframe)\b/i.test(input.bodyHtml) ||
    /(youtube\.com|youtu\.be|vimeo\.com)\//i.test(input.bodyHtml) ||
    hasFeatured;
  const paragraphs = extractParagraphs(input.bodyHtml);
  const titleTokens = input.seoTitle.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return {
    keywords,
    primary,
    plain,
    wordCount,
    combined: combinedKeywordDensity(plain, keywords, wordCount),
    densities: analyzeKeywordDensities(plain, keywords, wordCount),
    headings: extractHeadings(input.bodyHtml),
    firstParagraph: paragraphs[0] ?? "",
    hasExternal,
    hasDofollowExternal,
    hasInternal,
    contentImages,
    hasFeatured,
    hasMedia,
    urlLength: input.url.length,
    hasToc:
      /<!--\s*TOC_PLACEHOLDER\s*-->/.test(input.bodyHtml) ||
      /table of contents/i.test(input.bodyHtml) ||
      /class="[^"]*\btoc\b/i.test(input.bodyHtml) ||
      /id="toc"/i.test(input.bodyHtml),
    longParagraph: paragraphs.some((p) => words(p).length > 120),
    paragraphCount: paragraphs.length,
    powerWordCount: titleTokens.filter((t) => POWER_WORDS.includes(t)).length,
    listCount: (input.bodyHtml.match(/<(ul|ol)\b/gi) ?? []).length,
  };
}

export function buildChecklist(input: ChecklistInput): Checklist {
  const f = computeFacts(input);
  const kw = f.primary;
  const has = (text: string) => !!kw && containsPhrase(text, kw);

  // b3: slugified keyword in URL, or every keyword word slugified in the URL
  const urlSlug = slugifyLoose(input.url);
  const kwSlug = slugifyLoose(kw);
  const inUrl =
    !!kw && (urlSlug.includes(kwSlug) || kwSlug.split("-").every((w) => w && urlSlug.split("-").includes(w)));

  const firstTenPct = words(f.plain).slice(0, Math.max(1, Math.ceil(f.wordCount * 0.1))).join(" ");
  const titleTokens = input.seoTitle.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

  const basic: CheckResult[] = [
    check(has(input.seoTitle), "b1", "Hurray! You're using Focus Keyword in the SEO Title.", "Add Focus Keyword to the SEO title."),
    check(has(input.metaDescription), "b2", "Focus Keyword used inside SEO Meta Description.", "Add Focus Keyword to your SEO Meta Description."),
    check(inUrl, "b3", "Focus Keyword used in the URL.", "Use Focus Keyword in the URL."),
    check(has(firstTenPct), "b4", "Focus Keyword appears in the first 10% of the content.", "Use Focus Keyword at the beginning of your content."),
    check(has(f.plain), "b5", "Focus Keyword found in the content.", "Use Focus Keyword in the content."),
    check(
      f.wordCount >= 600,
      "b6",
      `Content is ${f.wordCount} words long. Good job!`,
      `Content is ${f.wordCount} words long. Consider using at least 600 words.`
    ),
  ];

  // a3: combined density
  let a3: CheckResult;
  const ds = densityStatus(f.combined.density);
  if (f.combined.density === 0) a3 = fail("a3", "Keyword Density is 0. Aim for around 1% Keyword Density.");
  else {
    const base = `Keyword Density is ${f.combined.density}, the Focus Keyword and combination appears ${f.combined.occurrences} times.`;
    if (ds === "passed") a3 = pass("a3", base);
    else if (ds === "needs_improvement") a3 = warn("a3", `${base} Aim for around 1% Keyword Density.`);
    else a3 = fail("a3", `${base} That is too high; reduce it to avoid keyword stuffing.`);
  }

  const noContent = !input.url || (f.wordCount === 0 && !input.seoTitle.trim());
  const a4 = noContent
    ? fail("a4", "Add a title and some content so the URL can be checked.")
    : check(
        f.urlLength <= 75,
        "a4",
        `URL is ${f.urlLength} characters long. Kudos!`,
        `URL is ${f.urlLength} characters long. Consider shortening it.`
      );

  const imageAlts = [...f.contentImages.map((i) => i.alt), input.featuredImage?.alt ?? ""];
  const additional: CheckResult[] = [
    check(
      !!kw && f.headings.some((h) => h.level >= 2 && has(h.text)),
      "a1",
      "Focus Keyword found in the subheading(s).",
      "Use Focus Keyword in subheading(s) like H2, H3, H4, etc.."
    ),
    check(
      !!kw && imageAlts.some((alt) => alt && has(alt)),
      "a2",
      "Focus Keyword found in image alt attribute(s).",
      "Add an image with your Focus Keyword as alt text."
    ),
    a3,
    a4,
    check(f.hasExternal, "a5", "Great! You are linking to external resources.", "Link out to external resources."),
    check(
      f.hasDofollowExternal,
      "a6",
      "At least one external link with DoFollow found in your content.",
      "Add DoFollow links pointing to external resources."
    ),
    check(
      f.hasInternal,
      "a7",
      "You are linking to other resources on your website which is great.",
      "We couldn't find any internal links in your content. Add some internal links to lead the reader to relevant resources."
    ),
    !kw
      ? fail("a8", "Set a Focus Keyword for this content.")
      : input.keywordUsedBefore === 0
        ? pass("a8", "You haven't used this Focus Keyword before.")
        : fail("a8", `You've used this Focus Keyword ${input.keywordUsedBefore} time(s) before, it's best to only use it once.`),
  ];

  const titleReadability: CheckResult[] = [
    check(
      !!kw && keywordNearTitleStart(input.seoTitle, kw),
      "t1",
      "Focus Keyword used at the beginning of SEO title.",
      "Use the Focus Keyword near the beginning of SEO title."
    ),
    check(
      titleTokens.some((t) => SENTIMENT_WORDS.includes(t)),
      "t2",
      "Your title has a positive or a negative sentiment.",
      "Your title doesn't contain a positive or negative sentiment word."
    ),
    check(
      f.powerWordCount > 0,
      "t3",
      `Your title contains ${f.powerWordCount} power word(s). Booyah!`,
      "Your title doesn't contain a power word. Add at least one."
    ),
    check(/\d/.test(input.seoTitle), "t4", "Your SEO title contains a number.", "Your SEO title doesn't contain a number."),
  ];

  const contentReadability: CheckResult[] = [
    check(
      f.hasToc,
      "c1",
      "You seem to be using a Table of Contents to break-down your text.",
      "You don't seem to be using a Table of Contents to break-down your text."
    ),
    f.paragraphCount === 0
      ? fail("c2", "Add some content with short paragraphs.")
      : check(!f.longParagraph, "c2", "You are using short paragraphs.", "At least one of your paragraphs is long. Consider using short paragraphs."),
    check(f.hasMedia, "c3", "Your content contains images and/or video(s).", "You are not using rich media like images or videos."),
  ];

  return { groups: { basic, additional, titleReadability, contentReadability }, facts: f };
}
