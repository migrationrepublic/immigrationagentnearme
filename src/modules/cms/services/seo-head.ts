import "server-only";
import { extractImages } from "../core/text";
import { SITE_URL, absoluteUrl } from "@/config/site";
import { faqItems, renderBlocksToHtml, stepItems } from "../core/blocks";
import { autoDescriptionFor } from "../core/rank-math";
import { robotsContent, renderSeoHead, type RenderedHead } from "../core/head";
import { focusKeywordList } from "../core/keywords";
import { buildSchemaGraph, validateSchemaGraph, type SchemaValidation } from "../core/schema";
import { effectiveDescription, effectiveTitle, type GeneralSettings } from "../core/settings";
import { db } from "./db";
import { rowToPayload, type PostRow } from "./post-data";
import { getGeneralSettings } from "./settings";

/** The full SEO head for a saved post (spec §11.1–11.2). */

export interface PostHead {
  head: RenderedHead;
  graph: Record<string, unknown>;
  validation: SchemaValidation;
  canonical: string;
  title: string;
  description: string;
  robots: string;
}

export function postCanonical(row: Pick<PostRow, "slug" | "legacy_path" | "seo">): string {
  const manual = (row.seo?.canonical_url ?? "").trim();
  if (manual) return manual;
  return SITE_URL + (row.legacy_path || `/${row.slug}/`);
}

export async function buildPostHead(row: PostRow, settingsIn?: GeneralSettings): Promise<PostHead> {
  const settings = settingsIn ?? (await getGeneralSettings());
  const p = rowToPayload(row);
  const title = effectiveTitle(p.seoTitleRaw, p.title, settings);
  // Same body HTML as computeView(), so the editor and the page agree on the automatic description.
  const description = effectiveDescription(p.metaDescriptionRaw, p.title, settings, autoDescriptionFor(p.rankMath, renderBlocksToHtml(p.bodyJson.blocks).html, p));
  const canonical = postCanonical(row);
  const robots = robotsContent(p.robotsIndex, p.robotsFollow, row.seo?.robots_advanced ?? {});

  const authorIds = [...p.authorIds];
  const [authorsRes, catsRes] = await Promise.all([
    authorIds.length ? db().from("seo_authors").select("id, slug, display_name, job_title, bio_short, same_as, credentials").in("id", authorIds) : Promise.resolve({ data: [] }),
    p.categoryIds.length ? db().from("seo_categories").select("name").in("id", p.categoryIds) : Promise.resolve({ data: [] }),
  ]);
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const authors = ((authorsRes.data ?? []) as any[])
    .sort((a, b) => authorIds.indexOf(a.id) - authorIds.indexOf(b.id))
    .map((a) => ({ slug: a.slug, displayName: a.display_name, jobTitle: a.job_title, bio: a.bio_short, sameAs: a.same_as ?? [], credentials: a.credentials ?? [] }));
  const categories = ((catsRes.data ?? []) as any[]).map((c) => c.name as string);
  /* eslint-enable @typescript-eslint/no-explicit-any */

  const image = row.featured ? { url: absoluteUrl(row.featured.url), width: row.featured.width, height: row.featured.height } : null;
  // Rank Math parity: the schema image is the featured image, else the first image in the content.
  // (Schema only: the social og:image stays as before.)
  // schema_image = 'none': the live WordPress page had no schema image (set by the importer).
  const firstImage = image || row.schema?.schema_image === "none" ? null : extractImages(row.body_html ?? "")[0]?.src;
  const schemaImage = image ?? (firstImage ? { url: absoluteUrl(firstImage.replace(/&amp;/g, "&")), width: null, height: null } : null);
  let customJsonLd: unknown = null;
  try {
    customJsonLd = p.customJsonLd.trim() ? JSON.parse(p.customJsonLd) : null;
  } catch {
    customJsonLd = null;
  }
  const graph = buildSchemaGraph({
    siteUrl: SITE_URL,
    settings,
    postType: row.post_type,
    url: canonical,
    title: p.customH1 || p.title,
    description,
    headline: row.schema?.headline_override || p.customH1 || p.title,
    breadcrumbTitle: p.breadcrumbTitle,
    publishedAt: row.published_at,
    modifiedAt: row.modified_at ?? row.published_at,
    language: row.language || "en-US",
    wordCount: row.word_count,
    articleType: p.articleType,
    keywords: focusKeywordList(p.focusKeyword, p.additionalKeywords),
    categories,
    image: schemaImage,
    authors,
    primaryEntity: p.primaryEntity.name ? p.primaryEntity : null,
    answerSummary: p.answerSummary,
    references: p.references,
    faq: faqItems(p.bodyJson.blocks),
    steps: stepItems(p.bodyJson.blocks),
    faqEnabled: p.faqEnabled,
    howtoEnabled: p.howtoEnabled,
    disableAuto: !!row.schema?.disable_auto,
    customJsonLd,
    customMode: row.schema?.custom_mode === "replace" ? "replace" : "add",
  });
  const validation = validateSchemaGraph(graph);

  const ogTitle = p.useSeoValues || !p.ogTitle.trim() ? title : p.ogTitle;
  const ogDescription = p.useSeoValues || !p.ogDescription.trim() ? description || p.excerpt : p.ogDescription;
  const socialImage = image?.url ?? (settings.defaultSocialImage ? absoluteUrl(settings.defaultSocialImage) : settings.organization.logoUrl ? absoluteUrl(settings.organization.logoUrl) : null);
  const head = renderSeoHead({
    title,
    description,
    canonical,
    robots,
    siteName: settings.siteName,
    ogType: "article",
    ogTitle,
    ogDescription,
    image: socialImage ? { url: socialImage, alt: row.featured_alt_override || row.featured?.alt || p.title } : null,
    publishedTime: row.published_at,
    modifiedTime: row.modified_at,
    section: categories.filter((c) => c.toLowerCase() !== "uncategorized")[0] ?? null,
    authors: authors.map((a) => a.displayName),
    twitterCard: p.twitterCard,
    twitterSite: settings.twitterSite,
    twitterTitle: !p.useSeoValues && p.twitterTitle.trim() ? p.twitterTitle : ogTitle,
    twitterDescription: !p.useSeoValues && p.twitterDescription.trim() ? p.twitterDescription : ogDescription,
    jsonLd: graph,
  });
  return { head, graph, validation, canonical, title, description, robots };
}
