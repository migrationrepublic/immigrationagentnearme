/** Shared CMS types (browser-safe). */
import type { RankMathSnapshot } from "./rank-math";

export const POST_STATUSES = ["draft", "pending_review", "scheduled", "published", "unpublished", "trashed"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const ARTICLE_TYPES = ["BlogPosting", "Article", "NewsArticle"] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];

export interface Block {
  id?: string;
  type: string;
  data: Record<string, unknown>;
}
export interface BodyJson {
  blocks: Block[];
}

export interface ReferenceInput {
  title: string;
  url: string;
  publisher?: string | null;
  publishedDate?: string | null;
  note?: string | null;
}

/** The editor payload (spec §7.4.7), camelCase. */
export interface EditorPayload {
  postType: string;
  title: string;
  slug: string;
  bodyJson: BodyJson;
  excerpt: string;
  featuredMediaId: string | null;
  featuredAltOverride: string | null;
  featuredCaptionOverride: string | null;
  primaryCategoryId: string | null;
  authorIds: string[];
  tagIds: string[];
  categoryIds: string[];
  reviewedBy: string | null;
  focusKeyword: string;
  additionalKeywords: string[];
  seoTitleRaw: string;
  metaDescriptionRaw: string;
  canonicalUrl: string;
  robotsIndex: boolean;
  robotsFollow: boolean;
  breadcrumbTitle: string;
  customH1: string;
  sitemapInclude: boolean;
  isCornerstone: boolean;
  useSeoValues: boolean;
  ogTitle: string;
  ogDescription: string;
  twitterCard: "summary" | "summary_large_image";
  twitterTitle: string;
  twitterDescription: string;
  articleType: ArticleType;
  faqEnabled: boolean;
  howtoEnabled: boolean;
  customJsonLd: string;
  primaryQuestion: string;
  answerSummary: string;
  primaryEntity: { name: string; sameAs: string };
  references: ReferenceInput[];
  showUpdatedDate: boolean;
  /** Read-only: what Rank Math printed at migration time (never accepted from the client). */
  rankMath: RankMathSnapshot | null;
  minor_update?: boolean;
  version?: number;
}

export interface MediaItem {
  id: string;
  filename: string;
  url: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  size_bytes: number;
  title: string;
  alt: string;
  caption: string;
  description: string;
  created_at: string;
  usedIn?: { id: string; title: string }[];
}

export interface CheckResult {
  id: string;
  status: "pass" | "fail" | "warn";
  message: string;
  tip?: string;
}

export type ScoreBand = "good" | "ok" | "poor" | "none";

export function scoreBand(score: number | null | undefined): ScoreBand {
  if (score === null || score === undefined) return "none";
  return score >= 80 ? "good" : score >= 60 ? "ok" : "poor";
}

export const STATUS_LABELS: Record<PostStatus, string> = {
  draft: "Draft",
  pending_review: "Pending Review",
  scheduled: "Scheduled",
  published: "Published",
  unpublished: "Unpublished",
  trashed: "Trash",
};

/** The signed-in user as client components see it (no secrets). */
export interface ClientUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
  permissions: string[];
}
