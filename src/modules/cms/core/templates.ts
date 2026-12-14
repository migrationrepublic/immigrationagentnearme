import { renderBlocksToHtml, type Design } from "./blocks";
import { sanitizeHtml } from "./sanitizer";
import { escapeHtml, stripTags } from "./text";
import type { Block } from "./types";

/**
 * Which design each content type uses. There is no template picker in the
 * editor: the type decides (Migration Republic decision, 2026-11-29).
 *
 *   pv    → subclass.html / occupation.html design
 *   story → visasolution.html / successstorie.html design
 *
 * Types not listed (blog posts) use the standard article layout.
 */
export const DESIGN_BY_TYPE: Readonly<Record<string, Design>> = {
  visa_subclass: "pv",
  occupation: "pv",
  appeal_review: "pv",
  visa_solution: "story",
  success_story: "story",
};

export function designFor(postType: string | null | undefined): Design | null {
  return (postType && DESIGN_BY_TYPE[postType]) || null;
}

export const firstHero = (blocks: Block[]): Block | null => blocks.find((b) => b.type === "hero") ?? null;

/** Imported WordPress pages carry their own scoped CSS and render verbatim ("exact" mode). */
export const pageStyle = (blocks: Block[]): string | null => {
  const b = blocks.find((x) => x.type === "page_style");
  return b ? String(b.data?.css ?? "").replace(/</g, "") : null;
};

/**
 * Imported WordPress page ("exact" mode): every block in its ORIGINAL order,
 * verbatim (sanitized); the hero keeps the live H1. Nothing is added.
 */
export function renderExact(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.type === "page_style") return "";
      if (b.type === "hero") return sanitizeHtml(String(b.data?.html ?? ""), { design: true, allowH1: true });
      return renderBlocksToHtml([b], { design: "pv" }).html;
    })
    .join("\n");
}

/** Plain text of the first <h1> in a hero (used to keep "Custom H1" in sync). */
export function heroH1Text(html: string): string {
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html ?? "");
  return m ? stripTags(m[1]).replace(/\s+/g, " ").trim() : "";
}

/**
 * The hero, which holds the page's ONE <h1>. Without a hero block the template
 * renders a plain hero with the H1. A hero with no H1 gets one; extra H1s
 * become H2.
 */
export function renderHero(blocks: Block[], design: Design, h1: string, opts: { exact?: boolean } = {}): string {
  const hero = firstHero(blocks);
  if (opts.exact) {
    // Imported pages: render exactly what the live page had (even when it had no H1).
    return hero ? sanitizeHtml(String(hero.data?.html ?? ""), { design: true, allowH1: true }) : "";
  }
  const safeH1 = escapeHtml(h1 || "Untitled");
  const fallback =
    design === "pv"
      ? `<div class="pv-section pv-hero-default"><h1 class="pv-h1">${safeH1}</h1><div class="pv-underline"></div></div>`
      : `<section class="hero"><div class="wrap"><h1>${safeH1}</h1></div></section>`;
  if (!hero) return fallback;
  let html = sanitizeHtml(String(hero.data?.html ?? ""), { design: true, allowH1: true }).trim();
  if (!html) return fallback;
  let seen = 0;
  html = html.replace(/<(\/?)h1\b([^>]*)>/gi, (_t, close: string, attrs: string) => {
    if (!close) seen++;
    const level = seen > 1 ? "h2" : "h1";
    return close ? `</${level}>` : `<${level}${attrs}>`;
  });
  if (seen === 0) {
    html = design === "pv" ? `<h1 class="pv-h1">${safeH1}</h1>${html}` : `<section class="hero"><div class="wrap"><h1>${safeH1}</h1></div></section>${html}`;
  }
  return html;
}
