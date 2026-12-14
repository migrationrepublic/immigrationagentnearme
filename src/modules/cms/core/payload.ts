import { focusKeywordList, MAX_FOCUS_KEYWORDS } from "./keywords";
import { ARTICLE_TYPES, type ArticleType, type Block, type EditorPayload, type ReferenceInput } from "./types";

/** Editor payload defaults and field-by-field coercion of untrusted JSON (spec §7.4.7). */

export function emptyPayload(postType = "post", articleType: ArticleType = "BlogPosting"): EditorPayload {
  return {
    postType,
    title: "",
    slug: "",
    bodyJson: { blocks: [] },
    excerpt: "",
    featuredMediaId: null,
    featuredAltOverride: null,
    featuredCaptionOverride: null,
    primaryCategoryId: null,
    authorIds: [],
    tagIds: [],
    categoryIds: [],
    reviewedBy: null,
    focusKeyword: "",
    additionalKeywords: [],
    seoTitleRaw: "",
    metaDescriptionRaw: "",
    canonicalUrl: "",
    robotsIndex: true,
    robotsFollow: true,
    breadcrumbTitle: "",
    customH1: "",
    sitemapInclude: true,
    isCornerstone: false,
    useSeoValues: true,
    ogTitle: "",
    ogDescription: "",
    twitterCard: "summary_large_image",
    twitterTitle: "",
    twitterDescription: "",
    articleType,
    faqEnabled: true,
    howtoEnabled: true,
    customJsonLd: "",
    primaryQuestion: "",
    answerSummary: "",
    primaryEntity: { name: "", sameAs: "" },
    references: [],
    showUpdatedDate: false,
    rankMath: null,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const s = (v: unknown, f: string, max = 100_000) => (typeof v === "string" ? v.slice(0, max) : f);
const b = (v: unknown, f: boolean) => (typeof v === "boolean" ? v : f);
const id = (v: unknown, f: string | null) => (v === null ? null : typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : f);
const ids = (v: unknown, f: string[]) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 200) : f;

function blocks(v: unknown, f: Block[]): Block[] {
  if (!isObj(v) || !Array.isArray(v.blocks)) return f;
  return v.blocks
    .filter((x): x is Record<string, unknown> => isObj(x) && typeof x.type === "string")
    .slice(0, 2000)
    .map((x) => ({ ...(typeof x.id === "string" ? { id: x.id.slice(0, 64) } : {}), type: String(x.type).slice(0, 40), data: isObj(x.data) ? x.data : {} }));
}

function refs(v: unknown, f: ReferenceInput[]): ReferenceInput[] {
  if (!Array.isArray(v)) return f;
  return v
    .filter(isObj)
    .map((r) => ({
      title: s(r.title, "", 500),
      url: s(r.url, "", 2000).trim(),
      publisher: typeof r.publisher === "string" ? r.publisher.slice(0, 300) : null,
      publishedDate: typeof r.publishedDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.publishedDate) ? r.publishedDate.slice(0, 10) : null,
      note: typeof r.note === "string" ? r.note.slice(0, 1000) : null,
    }))
    .filter((r) => r.url)
    .slice(0, 50);
}

/** Coerces untrusted JSON field by field, filling gaps from `saved`. */
export function coercePayload(raw: unknown, saved: EditorPayload): EditorPayload {
  const r = isObj(raw) ? raw : {};
  const keywords = focusKeywordList(
    typeof r.focusKeyword === "string" ? r.focusKeyword : saved.focusKeyword,
    Array.isArray(r.additionalKeywords) ? r.additionalKeywords : saved.additionalKeywords
  );
  const entity = isObj(r.primaryEntity) ? r.primaryEntity : saved.primaryEntity;
  return {
    postType: s(r.postType, saved.postType, 32),
    title: s(r.title, saved.title, 500).trim(),
    slug: s(r.slug, saved.slug, 200).trim().toLowerCase(),
    bodyJson: { blocks: blocks(r.bodyJson, saved.bodyJson.blocks) },
    excerpt: s(r.excerpt, saved.excerpt, 5000),
    featuredMediaId: "featuredMediaId" in r ? id(r.featuredMediaId, saved.featuredMediaId) : saved.featuredMediaId,
    featuredAltOverride: "featuredAltOverride" in r ? (typeof r.featuredAltOverride === "string" ? r.featuredAltOverride.slice(0, 500) : null) : saved.featuredAltOverride,
    featuredCaptionOverride: "featuredCaptionOverride" in r ? (typeof r.featuredCaptionOverride === "string" ? r.featuredCaptionOverride.slice(0, 1000) : null) : saved.featuredCaptionOverride,
    primaryCategoryId: "primaryCategoryId" in r ? id(r.primaryCategoryId, saved.primaryCategoryId) : saved.primaryCategoryId,
    authorIds: ids(r.authorIds, saved.authorIds),
    tagIds: ids(r.tagIds, saved.tagIds),
    categoryIds: ids(r.categoryIds, saved.categoryIds),
    reviewedBy: "reviewedBy" in r ? id(r.reviewedBy, saved.reviewedBy) : saved.reviewedBy,
    focusKeyword: keywords[0] ?? "",
    additionalKeywords: keywords.slice(1, MAX_FOCUS_KEYWORDS),
    seoTitleRaw: s(r.seoTitleRaw, saved.seoTitleRaw, 300).trim(),
    metaDescriptionRaw: s(r.metaDescriptionRaw, saved.metaDescriptionRaw, 1000).trim(),
    canonicalUrl: s(r.canonicalUrl, saved.canonicalUrl, 2000).trim(),
    robotsIndex: b(r.robotsIndex, saved.robotsIndex),
    robotsFollow: b(r.robotsFollow, saved.robotsFollow),
    breadcrumbTitle: s(r.breadcrumbTitle, saved.breadcrumbTitle, 300).trim(),
    customH1: s(r.customH1, saved.customH1, 500).trim(),
    sitemapInclude: b(r.sitemapInclude, saved.sitemapInclude),
    isCornerstone: b(r.isCornerstone, saved.isCornerstone),
    useSeoValues: b(r.useSeoValues, saved.useSeoValues),
    ogTitle: s(r.ogTitle, saved.ogTitle, 300),
    ogDescription: s(r.ogDescription, saved.ogDescription, 1000),
    twitterCard: r.twitterCard === "summary" || r.twitterCard === "summary_large_image" ? r.twitterCard : saved.twitterCard,
    twitterTitle: s(r.twitterTitle, saved.twitterTitle, 300),
    twitterDescription: s(r.twitterDescription, saved.twitterDescription, 1000),
    articleType: (ARTICLE_TYPES as readonly string[]).includes(String(r.articleType)) ? (r.articleType as ArticleType) : saved.articleType,
    faqEnabled: b(r.faqEnabled, saved.faqEnabled),
    howtoEnabled: b(r.howtoEnabled, saved.howtoEnabled),
    customJsonLd: s(r.customJsonLd, saved.customJsonLd, 100_000),
    primaryQuestion: s(r.primaryQuestion, saved.primaryQuestion, 500),
    answerSummary: s(r.answerSummary, saved.answerSummary, 2000),
    primaryEntity: { name: s(entity.name, "", 300), sameAs: s(entity.sameAs, "", 2000) },
    references: refs(r.references, saved.references),
    showUpdatedDate: b(r.showUpdatedDate, saved.showUpdatedDate),
    rankMath: saved.rankMath ?? null, // server-owned: never taken from the client
    ...(typeof r.minor_update === "boolean" ? { minor_update: r.minor_update } : {}),
    ...(typeof r.version === "number" && Number.isInteger(r.version) ? { version: r.version } : {}),
  };
}

/** Stable key for dirty tracking (without version/minor_update). */
export function payloadKey(p: EditorPayload): string {
  const { version: _v, minor_update: _m, ...rest } = p;
  void _v;
  void _m;
  return JSON.stringify(rest);
}

/** Canonical rules (spec §9 update step 4). Returns an error message or null. */
export function canonicalError(url: string): string | null {
  const u = url.trim();
  if (!u) return null;
  if (/^(javascript|data|vbscript):/i.test(u)) return "Canonical URL must be an absolute https:// URL.";
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return "Canonical URL must be an absolute https:// URL.";
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "Canonical URL must be an absolute https:// URL.";
  if (parsed.hash) return "Canonical URL must not contain a #fragment.";
  return null;
}
