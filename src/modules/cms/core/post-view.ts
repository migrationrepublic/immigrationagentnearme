import { renderBlocksToHtml, type RenderResult } from "./blocks";
import { autoDescriptionFor, rankMathScoreFor } from "./rank-math";
import { gradeFor, scoreSeo, type ScoreSheet } from "./seo-score";
import { effectiveDescription, effectiveTitle, type GeneralSettings } from "./settings";
import type { EditorPayload } from "./types";

/**
 * The single computation behind every SEO score (spec §7.4.7 "Live analysis",
 * §8.4): the editor runs it live, the server runs it on save. Same inputs →
 * same number in the editor, the Posts list and the dashboard.
 */

export interface ScoreContext {
  settings: GeneralSettings;
  siteUrl: string;
  legacyPath: string | null;
  keywordUsedBefore: number;
  brokenLinkCount: number;
  featuredImage: { url: string; alt: string } | null;
}

export interface ComputedView {
  render: RenderResult;
  seoTitle: string;
  metaDescription: string;
  path: string;
  url: string;
  sheet: ScoreSheet;
  /** Rank Math's saved score while the post is unchanged since the migration (then it is the shown total). */
  rankMathScore: number | null;
}

export function postPathFor(slug: string, legacyPath: string | null): string {
  return legacyPath || (slug ? `/${slug}/` : "");
}

export function computeView(p: EditorPayload, ctx: ScoreContext): ComputedView {
  const render = renderBlocksToHtml(p.bodyJson.blocks);
  const seoTitle = effectiveTitle(p.seoTitleRaw, p.title, ctx.settings);
  const metaDescription = effectiveDescription(p.metaDescriptionRaw, p.title, ctx.settings, autoDescriptionFor(p.rankMath, render.html, p));
  const path = postPathFor(p.slug, ctx.legacyPath);
  const url = path ? ctx.siteUrl + path : "";
  const siteHost = (() => {
    try {
      return new URL(ctx.siteUrl).host;
    } catch {
      return "";
    }
  })();
  const computed = scoreSeo({
    focusKeyword: p.focusKeyword,
    additionalKeywords: p.additionalKeywords,
    seoTitle,
    metaDescription,
    url,
    bodyHtml: render.html,
    keywordUsedBefore: ctx.keywordUsedBefore,
    siteHost,
    featuredImage: ctx.featuredImage,
    autoSchemaEnabled: true,
    brokenLinkCount: ctx.brokenLinkCount,
    robotsIndex: p.robotsIndex,
    canonicalUrl: p.canonicalUrl,
  });
  // Imported posts keep Rank Math's saved score until they are edited (owner's decision 2026-12-06).
  const rankMathScore = rankMathScoreFor(p.rankMath, render.html, p);
  const sheet = rankMathScore === null ? computed : { ...computed, total: rankMathScore, grade: gradeFor(rankMathScore) };
  return { render, seoTitle, metaDescription, path, url, sheet, rankMathScore };
}
