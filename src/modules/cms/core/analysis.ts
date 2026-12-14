import { combinedKeywordDensity, containsPhrase, countKeywordOccurrences, focusKeywordList, keywordNearTitleStart, keywordTokens } from "./keywords";
import { countWords, extractHeadings, extractImages, extractLinks, extractParagraphs, hostOf, stripTags, words } from "./text";

/** Extended SEO / Readability / Technical / GEO / AEO analysis (spec §8.3, config v1). */

export type AnalysisStatus = "passed" | "needs_improvement" | "failed" | "not_applicable";
export interface AnalysisCheck {
  id: string;
  name: string;
  status: AnalysisStatus;
  pointsEarned: number;
  maxPoints: number;
  message: string;
  fixAdvice: string;
}
export interface AnalysisGroup {
  score: number;
  checks: AnalysisCheck[];
}

export const ANALYSIS_CONFIG_V1 = {
  weights: { basic: 40, additional: 25, readability: 20, technical: 15 },
  thresholds: {
    wordCount: { good: 800, min: 300 },
    keywordDensity: { min: 0.5, max: 2.5, stuffing: 3.0 },
    fleschReadingEase: { good: 60, ok: 40 },
    avgSentenceLength: { good: 20, ok: 25 },
    longSentenceRatioMax: 25,
    paragraphMaxWords: 150,
    passiveVoiceMax: 10,
  },
};

export interface AnalysisInput {
  title: string;
  seoTitle: string;
  metaDescription: string;
  slug: string;
  url: string;
  bodyHtml: string;
  focusKeyword: string;
  additionalKeywords: readonly string[];
  customH1: string;
  robotsIndex: boolean;
  canonicalUrl: string;
  sitemapInclude: boolean;
  featuredImage: { url: string; alt: string; width: number | null } | null;
  schemaErrors: number;
  schemaWarnings: number;
  duplicateTitles: number;
  duplicateDescriptions: number;
  keywordUsedBefore: number;
  brokenLinks: number;
  socialComplete: boolean;
  siteHost: string;
  trustedDomains: readonly string[];
  brandAliases: readonly string[];
  authorsWithCredentials: number;
  authorCount: number;
  organizationComplete: boolean;
  referenceCount: number;
  publishedAt: string | null;
  modifiedAt: string | null;
  reviewIntervalMonths: number;
  reviewedAt: string | null;
  primaryQuestion: string;
  relatedQuestions: readonly string[];
  answerSummary: string;
  primaryEntityName: string;
  hasFaq: boolean;
  hasSteps: boolean;
  originalInsight: string;
}

export interface AnalysisResult {
  overall: number;
  basic: AnalysisGroup;
  additional: AnalysisGroup;
  readability: AnalysisGroup;
  technical: AnalysisGroup;
  geo: AnalysisGroup;
  aeo: AnalysisGroup;
  geoDimensions: Record<string, "strong" | "partial" | "weak">;
  wordCount: number;
  readingTimeMin: number;
  fleschReadingEase: number;
}

function c(id: string, name: string, max: number, status: AnalysisStatus, message: string, fixAdvice = ""): AnalysisCheck {
  const pointsEarned = status === "passed" || status === "not_applicable" ? max : status === "needs_improvement" ? max / 2 : 0;
  return { id, name, status, pointsEarned, maxPoints: max, message, fixAdvice };
}
const tri = (good: boolean, ok: boolean): AnalysisStatus => (good ? "passed" : ok ? "needs_improvement" : "failed");
function group(checks: AnalysisCheck[]): AnalysisGroup {
  const max = checks.reduce((s, x) => s + x.maxPoints, 0);
  const earned = checks.reduce((s, x) => s + x.pointsEarned, 0);
  return { score: max ? Math.round((earned / max) * 100) : 0, checks };
}

// ── Readability helpers ──────────────────────────────────────────────────────
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const s = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const m = s.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'“])/).map((s) => s.trim()).filter((s) => words(s).length > 0);
}
export function fleschReadingEase(text: string): number {
  const ws = words(text);
  const ss = sentences(text);
  if (!ws.length || !ss.length) return 0;
  const syl = ws.reduce((n, w) => n + syllables(w), 0);
  const score = 206.835 - 1.015 * (ws.length / ss.length) - 84.6 * (syl / ws.length);
  return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10;
}

/** Arial 20px per-character widths (approximate), for title/description pixel limits. */
const WIDTHS: Record<string, number> = {
  " ": 5.6, "!": 5.6, '"': 7.1, "#": 11.1, $: 11.1, "%": 17.8, "&": 13.3, "'": 3.8, "(": 6.7, ")": 6.7, "*": 7.8, "+": 11.7,
  ",": 5.6, "-": 6.7, ".": 5.6, "/": 5.6, ":": 5.6, ";": 5.6, "<": 11.7, "=": 11.7, ">": 11.7, "?": 11.1, "@": 20.3, "|": 5.2,
  I: 5.6, J: 10, M: 16.7, W: 18.9, f: 5.6, i: 4.4, j: 4.4, l: 4.4, m: 16.7, r: 6.7, t: 5.6, w: 14.4,
};
export function calculatePixelWidth(text: string, scale = 1): number {
  let w = 0;
  for (const ch of text) {
    if (WIDTHS[ch] !== undefined) w += WIDTHS[ch];
    else if (/[A-Z]/.test(ch)) w += 13.3;
    else if (/[a-z]/.test(ch)) w += 11.1;
    else if (/[0-9]/.test(ch)) w += 11.1;
    else w += 11.1;
  }
  return Math.round(w * scale);
}

const PASSIVE = /\b(am|is|are|was|were|be|been|being)\s+(\w+ed|\w+en|made|done|given|taken|known|seen|built|paid|sent|held|kept|told|found|granted|issued|approved|refused)\b/gi;

export function runSeoAnalysis(input: AnalysisInput): AnalysisResult {
  const t = ANALYSIS_CONFIG_V1.thresholds;
  const keywords = focusKeywordList(input.focusKeyword, input.additionalKeywords);
  const kw = keywords[0] ?? "";
  const plain = stripTags(input.bodyHtml);
  const wc = countWords(plain);
  const headings = extractHeadings(input.bodyHtml);
  const subs = headings.filter((h) => h.level >= 2 && h.level <= 4);
  const imgs = extractImages(input.bodyHtml);
  const links = extractLinks(input.bodyHtml);
  const siteHost = input.siteHost.replace(/^www\./, "");
  const external = links.filter((l) => /^https?:\/\//i.test(l.href) && hostOf(l.href) !== siteHost);
  const internal = links.filter((l) => !/^(#|mailto:|tel:|javascript:)/i.test(l.href) && (!/^https?:\/\//i.test(l.href) || hostOf(l.href) === siteHost));
  const paragraphs = extractParagraphs(input.bodyHtml);
  const ss = sentences(plain);
  const flesch = fleschReadingEase(plain);
  const has = (text: string) => !!kw && containsPhrase(text, kw);
  const density = combinedKeywordDensity(plain, keywords, wc).density;

  // ── Basic ──
  const kwTokens = keywordTokens(kw);
  const titleTokens = keywordTokens(input.seoTitle);
  const partialTitle = kwTokens.length > 0 && kwTokens.some((x) => titleTokens.includes(x));
  const slugTokens = keywordTokens(input.slug);
  const slugShare = kwTokens.length ? kwTokens.filter((x) => slugTokens.includes(x)).length / kwTokens.length : 0;
  const firstTen = words(plain).slice(0, Math.max(1, Math.ceil(wc * 0.1))).join(" ");
  const h1 = input.customH1.trim() || input.title;
  const subsWithKw = subs.filter((h) => has(h.text)).length;
  const sections = input.bodyHtml.split(/<h2\b/i).slice(1).map(stripTags);
  const sectionsWithKw = sections.filter((s) => has(s)).length;
  const altCount = imgs.filter((i) => i.alt.trim()).length;
  const altsWithKw = imgs.filter((i) => has(i.alt)).length;
  const basic = group([
    c("B1", "Keyword in SEO title", 12, !kw ? "failed" : tri(has(input.seoTitle), partialTitle), has(input.seoTitle) ? "The focus keyword is in the SEO title." : "Add the focus keyword to the SEO title.", "Put the exact keyword in the title."),
    c("B2", "Keyword near the start of the title", 6, kw && keywordNearTitleStart(input.seoTitle, kw) ? "passed" : "failed", "The keyword should be in the first half of the title.", "Move the keyword towards the start."),
    c("B3", "Keyword in meta description", 10, !input.metaDescription.trim() ? "needs_improvement" : has(input.metaDescription) ? "passed" : "failed", "Use the keyword in the meta description.", "Write a description that includes the keyword."),
    c("B4", "Keyword in slug", 8, tri(slugShare === 1, slugShare >= 0.5), "The slug should contain the keyword.", "Edit the permalink."),
    c("B5", "Keyword in the first 10%", 10, has(firstTen) ? "passed" : "failed", "Introduce the topic early.", "Mention the keyword in the opening paragraph."),
    c("B6", "Keyword in H1", 10, has(h1) ? "passed" : "failed", "The H1 should contain the keyword.", "Add the keyword to the title or custom H1."),
    c("B7", "Keywords in subheadings", 8, !subs.length || !kw ? "failed" : subsWithKw / subs.length > 0.75 && subs.length >= 4 ? "needs_improvement" : subsWithKw > 0 ? "passed" : "failed", "Use the keyword in some subheadings (not all).", "Add it to one or two H2/H3s."),
    c("B8", "Keyword distribution", 6, wc < 600 ? "not_applicable" : tri(sections.length > 1 && sectionsWithKw / sections.length >= 0.5, sectionsWithKw > 0), "Spread the keyword across sections.", "Mention the topic in more sections."),
    c("B9", "Keyword density", 10, density === 0 ? "failed" : density > t.keywordDensity.stuffing ? "failed" : density >= t.keywordDensity.min && density <= t.keywordDensity.max ? "passed" : "needs_improvement", `Combined keyword density is ${density}%.`, "Aim for about 1%."),
    c("B10", "Content length", 10, tri(wc >= t.wordCount.good, wc >= t.wordCount.min), wc < t.wordCount.min ? `Thin content: ${wc} words.` : `${wc} words.`, "Expand the content."),
    c("B11", "Image alt coverage", 5, !imgs.length ? "not_applicable" : tri(altCount === imgs.length, altCount > 0), "Describe images with alt text.", "Add alt text where it helps."),
    c("B12", "Keyword in an image alt", 5, !imgs.length ? "not_applicable" : altsWithKw === 0 ? "failed" : altsWithKw / imgs.length > 0.5 && imgs.length > 2 ? "needs_improvement" : "passed", "One image alt can mention the keyword.", "Avoid stuffing alts."),
  ]);

  // ── Additional ──
  const trusted = new Set(input.trustedDomains.map((d) => d.replace(/^www\./, "")));
  const authoritative = external.filter((l) => {
    const h = hostOf(l.href) ?? "";
    return trusted.has(h) || /\.(gov|edu)(\.[a-z]{2})?$/.test(h) || [...trusted].some((d) => h.endsWith(`.${d}`));
  });
  const slugWords = input.slug.split("-").filter(Boolean).length;
  const additional = group([
    c("A1", "Internal links present", 12, internal.length ? "passed" : "failed", "Link to related pages on this site.", "Add internal links."),
    c("A2", "Internal link volume", 8, tri(internal.length >= Math.max(1, Math.floor(wc / 300)), internal.length > 0), "Longer content should have more internal links.", "Add one link per ~300 words."),
    c("A3", "External links present", 10, external.length ? "passed" : "failed", "Cite external sources.", "Link to an authoritative source."),
    c("A4", "External link authority", 8, !external.length ? "failed" : authoritative.length ? "passed" : "needs_improvement", "Link to trusted (.gov, .edu or listed) sources.", "Cite official sources."),
    c("A5", "External link count", 4, external.length > 0 && external.length <= Math.max(10, wc / 100) ? "passed" : external.length ? "needs_improvement" : "failed", "Keep external links reasonable.", ""),
    c("A6", "Table of contents for long content", 8, wc < 1500 && subs.length < 4 ? "not_applicable" : /class="toc"|TOC_PLACEHOLDER/i.test(input.bodyHtml) ? "passed" : "failed", "Long articles need a table of contents.", "Add a TOC block."),
    c("A7", "Unique SEO title", 12, input.duplicateTitles === 0 ? "passed" : "failed", input.duplicateTitles ? "Another published post has the same SEO title." : "The SEO title is unique.", "Change the title."),
    c("A8", "Unique meta description", 10, !input.metaDescription.trim() ? "needs_improvement" : input.duplicateDescriptions === 0 ? "passed" : "failed", "The meta description should be unique.", "Rewrite the description."),
    c("A9", "Descriptive slug", 10, tri(slugWords >= 3 && slugWords <= 6, slugWords > 0), "A slug of 3–6 words works best.", "Shorten or expand the slug."),
    c("A10", "No keyword cannibalisation", 8, !kw ? "not_applicable" : input.keywordUsedBefore === 0 ? "passed" : "failed", "Use each focus keyword on one post.", "Pick a different keyword."),
    c("A11", "SEO title length", 5, tri(input.seoTitle.length >= 30 && input.seoTitle.length <= 60, input.seoTitle.length > 0 && input.seoTitle.length <= 70), `The title is ${input.seoTitle.length} characters.`, "Aim for 30–60 characters."),
    c("A12", "Meta description length", 5, tri(input.metaDescription.length >= 120 && input.metaDescription.length <= 160, input.metaDescription.length > 0), `The description is ${input.metaDescription.length} characters.`, "Aim for 120–160 characters."),
  ]);

  // ── Readability ──
  const avgSentence = ss.length ? wc / ss.length : 0;
  const longRatio = ss.length ? (ss.filter((s) => words(s).length > 20).length / ss.length) * 100 : 0;
  const passiveCount = ss.filter((s) => PASSIVE.test(s) && !(PASSIVE.lastIndex = 0)).length;
  PASSIVE.lastIndex = 0;
  const passiveRatio = ss.length ? (passiveCount / ss.length) * 100 : 0;
  const starts = ss.map((s) => (s.split(/\s+/)[0] ?? "").toLowerCase());
  const repeatedStarts = starts.filter((s, i) => i > 1 && s === starts[i - 1] && s === starts[i - 2]).length;
  const firstH2 = input.bodyHtml.search(/<h2\b/i);
  const introWords = countWords(stripTags(firstH2 >= 0 ? input.bodyHtml.slice(0, firstH2) : input.bodyHtml));
  const hasConclusion = headings.some((h) => /conclusion|summary|final thoughts|key takeaways|next steps/i.test(h.text));
  const empty = wc === 0;
  const readability = group([
    c("R1", "Flesch reading ease", 20, empty ? "failed" : tri(flesch >= t.fleschReadingEase.good, flesch >= t.fleschReadingEase.ok), `Flesch reading ease: ${flesch}.`, "Use shorter words and sentences."),
    c("R2", "Average sentence length", 15, empty ? "failed" : tri(avgSentence <= t.avgSentenceLength.good, avgSentence <= t.avgSentenceLength.ok), `Average sentence: ${Math.round(avgSentence)} words.`, "Split long sentences."),
    c("R3", "Long sentences", 10, empty ? "failed" : longRatio <= t.longSentenceRatioMax ? "passed" : "needs_improvement", `${Math.round(longRatio)}% of sentences are over 20 words.`, ""),
    c("R4", "Paragraph length", 15, !paragraphs.length ? "failed" : paragraphs.every((p) => words(p).length <= t.paragraphMaxWords) ? "passed" : "needs_improvement", "Keep paragraphs under 150 words.", ""),
    c("R5", "Passive voice", 10, empty ? "failed" : passiveRatio <= t.passiveVoiceMax ? "passed" : "needs_improvement", `${Math.round(passiveRatio)}% passive sentences.`, "Prefer active voice."),
    c("R6", "Phrase variety", 10, empty ? "failed" : repeatedStarts === 0 ? "passed" : "needs_improvement", "Avoid starting consecutive sentences the same way.", ""),
    c("R7", "Introduction", 10, tri(introWords >= 40 && introWords <= 200, introWords > 0), `The introduction is ${introWords} words.`, "Write 40–200 words before the first H2."),
    c("R8", "Conclusion", 5, wc < 800 ? "not_applicable" : hasConclusion ? "passed" : "failed", "Long content should end with a conclusion.", "Add a summary section."),
    c("R9", "Subheading frequency", 5, wc < 300 ? "not_applicable" : subs.length >= Math.floor(wc / 300) ? "passed" : "needs_improvement", "Add a subheading at least every 300 words.", ""),
  ]);

  // ── Technical ──
  let skips = false;
  let prev = 1;
  for (const h of subs) {
    if (h.level > prev + 1) skips = true;
    prev = h.level;
  }
  const headingTexts = subs.map((h) => h.text.toLowerCase());
  const h1InBody = headings.filter((h) => h.level === 1).length;
  const technical = group([
    c("T1", "Indexable", 15, input.robotsIndex ? "passed" : "failed", input.robotsIndex ? "The page can be indexed." : "The page is set to noindex.", ""),
    c("T2", "Canonical uses https", 10, !input.canonicalUrl.trim() || /^https:\/\//i.test(input.canonicalUrl) ? "passed" : "failed", "Canonical URLs must use https.", ""),
    c("T3", "Exactly one H1", 10, h1InBody === 0 ? "passed" : "failed", h1InBody ? "The content contains an extra H1." : "The page has one H1 (the title).", "Use H2 for sections."),
    c("T4", "Heading hierarchy", 8, skips ? "failed" : "passed", skips ? "A heading level is skipped." : "Headings are in order.", ""),
    c("T5", "Unique, non-empty headings", 4, subs.some((h) => !h.text.trim()) || new Set(headingTexts).size !== headingTexts.length ? "failed" : "passed", "Headings should be unique.", ""),
    c("T6", "Structured data valid", 12, input.schemaErrors ? "failed" : input.schemaWarnings ? "needs_improvement" : "passed", input.schemaErrors ? "Structured data has errors." : "Structured data is valid.", ""),
    c("T7", "Unique meta tags", 6, input.duplicateTitles || input.duplicateDescriptions ? "failed" : "passed", "Titles and descriptions should be unique.", ""),
    c("T8", "Featured image at least 1200px wide", 8, !input.featuredImage?.url ? "failed" : (input.featuredImage.width ?? 0) >= 1200 ? "passed" : "needs_improvement", "Use a featured image at least 1200px wide.", ""),
    c("T9", "Responsive images", 8, !imgs.length ? "not_applicable" : imgs.every((i) => i.width === null || i.width <= 2400) ? "passed" : "needs_improvement", "Images should scale on mobile.", ""),
    c("T10", "Link health", 7, input.brokenLinks === 0 ? "passed" : "failed", input.brokenLinks ? `${input.brokenLinks} broken link(s).` : "No broken links found.", ""),
    c("T11", "Slug format", 4, /^[a-z0-9]+(-[a-z0-9]+)*$/.test(input.slug) ? "passed" : "failed", "Slugs use lowercase letters, numbers and hyphens.", ""),
    c("T12", "Sitemap inclusion", 4, !input.robotsIndex ? "not_applicable" : input.sitemapInclude ? "passed" : "failed", "Indexable posts should be in the sitemap.", ""),
    c("T13", "Social card metadata", 4, input.socialComplete ? "passed" : "needs_improvement", "Social cards need a title, description and image.", ""),
  ]);

  // ── GEO ──
  const numbersInText = (plain.match(/\b\d[\d,.%]*\b/g) ?? []).length;
  const now = Date.now();
  const last = Date.parse(input.reviewedAt ?? input.modifiedAt ?? input.publishedAt ?? "") || 0;
  const freshMs = input.reviewIntervalMonths * 30.44 * 86400000;
  const brand = input.brandAliases[0];
  const brandUsed = input.brandAliases.some((a) => a && plain.toLowerCase().includes(a.toLowerCase()));
  const definitions = /\b(is|are|means|refers to)\b\s+(a|an|the)\b/i.test(plain);
  const descriptiveHeadings = subs.length > 0 && subs.every((h) => words(h.text).length >= 2);
  const geo = group([
    c("G1", "Factual claims supported", 14, numbersInText === 0 ? "not_applicable" : external.length || input.referenceCount ? "passed" : "needs_improvement", "Back up figures with sources.", "Add references."),
    c("G2", "Authoritative references", 10, input.referenceCount > 0 || authoritative.length > 0 ? "passed" : "failed", "List authoritative references.", ""),
    c("G3", "Author credentials (E-E-A-T)", 10, input.authorsWithCredentials > 0 ? "passed" : input.authorCount > 0 ? "needs_improvement" : "failed", "Show who wrote it and why they are qualified.", ""),
    c("G4", "Organization authority", 6, input.organizationComplete ? "passed" : "needs_improvement", "Complete the organization details in Settings.", ""),
    c("G5", "Transparent datelines", 8, input.publishedAt ? "passed" : "needs_improvement", "Show published and updated dates.", ""),
    c("G6", "Content freshness", 8, !last ? "needs_improvement" : now - last <= freshMs ? "passed" : "failed", "Review content within its review interval.", ""),
    c("G7", "Entity clarity", 10, input.primaryEntityName.trim() ? "passed" : "needs_improvement", "Name the main entity this content is about.", ""),
    c("G8", "Brand name consistency", 6, !brand ? "not_applicable" : brandUsed ? "passed" : "needs_improvement", "Use the brand name consistently.", ""),
    c("G9", "Contextual internal links", 8, internal.length >= 2 ? "passed" : internal.length ? "needs_improvement" : "failed", "Link to related topics in context.", ""),
    c("G10", "Descriptive headings", 6, descriptiveHeadings ? "passed" : "needs_improvement", "Headings should describe their section.", ""),
    c("G11", "Clear definitions", 5, definitions ? "passed" : "needs_improvement", "Define key terms clearly.", ""),
    c("G12", "First-hand insight", 5, input.originalInsight.trim() ? "passed" : "needs_improvement", "Add first-hand experience or insight.", ""),
    c("G13", "Structured sections", 4, subs.length >= 2 ? "passed" : "needs_improvement", "Use sections with headings.", ""),
  ]);
  const dim = (s: number): "strong" | "partial" | "weak" => (s >= 80 ? "strong" : s >= 50 ? "partial" : "weak");
  const pct = (ids: string[]) => {
    const cs = geo.checks.filter((x) => ids.includes(x.id));
    const m = cs.reduce((s, x) => s + x.maxPoints, 0);
    return m ? (cs.reduce((s, x) => s + x.pointsEarned, 0) / m) * 100 : 0;
  };

  // ── AEO ──
  const summaryWords = countWords(input.answerSummary);
  const isHow = /^how\b/i.test(input.primaryQuestion.trim()) || /^how\b/i.test(input.title.trim());
  const questionHeadings = subs.filter((h) => /\?$/.test(h.text.trim()) || /^(what|how|why|when|who|which|can|do|does|is|are)\b/i.test(h.text)).length;
  const summaryTokens = keywordTokens(input.answerSummary).filter((w) => w.length > 3);
  const summaryOverlap = summaryTokens.length ? summaryTokens.filter((w) => countKeywordOccurrences(firstTen + " " + plain.slice(0, 1500), w) > 0).length / summaryTokens.length : 0;
  const aeo = group([
    c("Q1", "Primary question defined", 15, input.primaryQuestion.trim() ? "passed" : "failed", "Define the main question this page answers.", ""),
    c("Q2", "Direct quick answer", 15, tri(summaryWords >= 20 && summaryWords <= 60, summaryWords > 0), "Write a 20–60 word answer summary.", ""),
    c("Q3", "Related questions", 12, input.relatedQuestions.length >= 2 || input.hasFaq ? "passed" : input.relatedQuestions.length ? "needs_improvement" : "failed", "Answer related questions.", ""),
    c("Q4", "Concise answer structure", 12, paragraphs.length && words(paragraphs[0]).length <= 80 ? "passed" : "needs_improvement", "Lead with a short, direct answer.", ""),
    c("Q5", "FAQ section", 8, input.hasFaq ? "passed" : "failed", "Add an FAQ block.", ""),
    c("Q6", "Question-based headings", 8, questionHeadings >= 2 ? "passed" : questionHeadings ? "needs_improvement" : "failed", "Phrase some headings as questions.", ""),
    c("Q7", "Definitional clarity", 10, definitions ? "passed" : "needs_improvement", "Define the core term early.", ""),
    c("Q8", "Step-by-step process", 10, !isHow ? "not_applicable" : input.hasSteps || /<ol\b/i.test(input.bodyHtml) ? "passed" : "failed", "How-to content needs steps.", ""),
    c("Q9", "Visible answer matches summary", 10, !summaryWords ? "failed" : summaryOverlap >= 0.5 ? "passed" : "needs_improvement", "The page should visibly state the summary answer.", ""),
  ]);

  const w = ANALYSIS_CONFIG_V1.weights;
  const overall = Math.round(
    (basic.score * w.basic + additional.score * w.additional + readability.score * w.readability + technical.score * w.technical) /
      (w.basic + w.additional + w.readability + w.technical)
  );

  return {
    overall,
    basic,
    additional,
    readability,
    technical,
    geo,
    aeo,
    geoDimensions: {
      factually_supported: dim(pct(["G1", "G2"])),
      properly_structured: dim(pct(["G10", "G13"])),
      answer_oriented: dim(aeo.score),
      entity_rich: dim(pct(["G7", "G8", "G11"])),
      contextually_relevant: dim(pct(["G9"])),
      supported_by_references: dim(pct(["G2"])),
    },
    wordCount: wc,
    readingTimeMin: wc ? Math.max(1, Math.ceil(wc / 225)) : 0,
    fleschReadingEase: flesch,
  };
}
