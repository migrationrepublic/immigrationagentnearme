import "server-only";
import { SITE_URL } from "@/config/site";
import { runSeoAnalysis } from "../core/analysis";
import { faqItems, stepItems } from "../core/blocks";
import { computeView } from "../core/post-view";
import { SCORE_VERSION, type ScoreSheet } from "../core/seo-score";
import { db } from "./db";
import { loadPost, rowToPayload, scoreContextFor } from "./post-data";
import { buildPostHead } from "./seo-head";
import { getGeneralSettings } from "./settings";
import { reindexPostLinks } from "./links";

/** Stores both engines' results per post (spec §8.4). */

const pct = (earned: number, max: number) => (max ? Math.round((earned / max) * 100) : 0);

async function duplicateCounts(postId: string, titleHash: string | null, descHash: string | null) {
  const count = async (col: string, hash: string | null) => {
    if (!hash) return 0;
    const { count: n } = await db()
      .from("seo_post_seo")
      .select("post_id, seo_posts!inner(status)", { count: "exact", head: true })
      .eq(col, hash)
      .eq("seo_posts.status", "published")
      .neq("post_id", postId);
    return n ?? 0;
  };
  const [titles, descriptions] = await Promise.all([count("seo_title_hash", titleHash), count("meta_description_hash", descHash)]);
  return { titles, descriptions };
}

export async function refreshAnalysis(postId: string): Promise<ScoreSheet | null> {
  const row = await loadPost(postId);
  if (row.status === "trashed") return null;
  const settings = await getGeneralSettings();
  const payload = rowToPayload(row);
  const ctx = await scoreContextFor(row, payload, settings);
  const view = computeView(payload, ctx);
  const head = await buildPostHead(row, settings);
  const dups = await duplicateCounts(postId, row.seo?.seo_title_hash ?? null, row.seo?.meta_description_hash ?? null);

  const authorIds = payload.authorIds;
  const authors = authorIds.length
    ? (((await db().from("seo_authors").select("credentials, job_title").in("id", authorIds)).data ?? []) as { credentials: unknown[]; job_title: string | null }[])
    : [];
  const org = settings.organization;
  const extended = runSeoAnalysis({
    title: payload.title,
    seoTitle: view.seoTitle,
    metaDescription: view.metaDescription,
    slug: row.slug,
    url: view.url,
    bodyHtml: view.render.html,
    focusKeyword: payload.focusKeyword,
    additionalKeywords: payload.additionalKeywords,
    customH1: payload.customH1,
    robotsIndex: payload.robotsIndex,
    canonicalUrl: payload.canonicalUrl,
    sitemapInclude: payload.sitemapInclude,
    featuredImage: row.featured ? { url: row.featured.url, alt: row.featured.alt, width: row.featured.width } : null,
    schemaErrors: head.validation.errors.length,
    schemaWarnings: head.validation.warnings.length,
    duplicateTitles: dups.titles,
    duplicateDescriptions: dups.descriptions,
    keywordUsedBefore: ctx.keywordUsedBefore,
    brokenLinks: ctx.brokenLinkCount,
    socialComplete: !!(view.seoTitle && (view.metaDescription || payload.excerpt) && (row.featured || settings.defaultSocialImage)),
    siteHost: new URL(SITE_URL).host,
    trustedDomains: settings.trustedDomains,
    brandAliases: settings.brandAliases,
    authorsWithCredentials: authors.filter((a) => (a.credentials ?? []).length > 0 || a.job_title).length,
    authorCount: authors.length,
    organizationComplete: !!(org.name && org.logoUrl && (org.email || org.phone)),
    referenceCount: payload.references.length,
    publishedAt: row.published_at,
    modifiedAt: row.modified_at,
    reviewIntervalMonths: row.geo?.review_interval_months ?? 12,
    reviewedAt: row.geo?.reviewed_at ?? null,
    primaryQuestion: payload.primaryQuestion,
    relatedQuestions: Array.isArray(row.geo?.related_questions) ? row.geo.related_questions : [],
    answerSummary: payload.answerSummary,
    primaryEntityName: payload.primaryEntity.name,
    hasFaq: faqItems(payload.bodyJson.blocks).length > 0,
    hasSteps: stepItems(payload.bodyJson.blocks).length > 0,
    originalInsight: row.geo?.original_insight ?? "",
  });

  const cat = (k: string) => view.sheet.categories.find((c) => c.key === k)!;
  const tr = cat("titleReadability");
  const cr = cat("contentReadability");
  const { error } = await db().from("seo_analysis").upsert(
    {
      post_id: postId,
      config_version: SCORE_VERSION,
      overall: view.sheet.total,
      basic: pct(cat("basic").earned, cat("basic").max),
      additional: pct(cat("additional").earned, cat("additional").max),
      readability: pct(tr.earned + cr.earned, tr.max + cr.max),
      technical: pct(cat("technical").earned, cat("technical").max),
      geo: extended.geo.score,
      aeo: extended.aeo.score,
      checks: {
        sheet: { total: view.sheet.total, grade: view.sheet.grade, categories: view.sheet.categories, groups: view.sheet.checklist.groups, keywordDensities: view.sheet.checklist.facts.densities },
        extended: { overall: extended.overall, readabilityScore: extended.readability.score, basic: extended.basic, additional: extended.additional, readability: extended.readability, technical: extended.technical, geo: extended.geo, aeo: extended.aeo, geoDimensions: extended.geoDimensions, flesch: extended.fleschReadingEase },
      },
      analyzed_at: new Date().toISOString(),
    },
    { onConflict: "post_id" }
  );
  if (error) console.error("[cms/scoring] store failed:", error);
  await db()
    .from("seo_post_schema")
    .update({
      validation_status: head.validation.errors.length ? "errors" : head.validation.warnings.length ? "warnings" : "valid",
      validation_report: head.validation,
      validated_at: new Date().toISOString(),
    })
    .eq("post_id", postId);
  return view.sheet;
}

/** Re-indexes links and re-scores posts whose score is missing or older than SCORE_VERSION. */
export async function backfillMissing(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const { data } = await db().from("seo_analysis").select("post_id, config_version").in("post_id", ids);
  const fresh = new Set(((data ?? []) as { post_id: string; config_version: number | null }[]).filter((r) => (r.config_version ?? 0) >= SCORE_VERSION).map((r) => r.post_id));
  const stale = ids.filter((id) => !fresh.has(id));
  for (const id of stale) {
    try {
      await reindexPostLinks(id);
      await refreshAnalysis(id);
    } catch (err) {
      console.error("[cms/scoring] backfill failed:", id, err);
    }
  }
  return stale.length;
}

export async function backfillAllMissing(limit = 40): Promise<number> {
  const { data } = await db()
    .from("seo_post_list")
    .select("id")
    .neq("status", "trashed")
    .or(`seo_score.is.null,score_version.lt.${SCORE_VERSION}`)
    .limit(limit);
  return backfillMissing(((data ?? []) as { id: string }[]).map((r) => r.id));
}
