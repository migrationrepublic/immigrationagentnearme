"use client";

import type { Design } from "@/modules/cms/core/blocks";
import type { Block } from "@/modules/cms/core/types";
import { newBlockId } from "./paste-clean";

/**
 * "Paste HTML" for the template designs: turns a page written in the design's
 * HTML (subclass.html, occupation.html, visasolution.html, successstorie.html)
 * into editor blocks.
 *
 *   section with the <h1>   → hero block (the template renders it)
 *   FAQ section             → FAQ block (the CMS generates FAQ schema from it)
 *   every other section     → design section block (editable, sanitized on render)
 *   <style>, <script>, contact bar, page chrome → removed (built into the template)
 */

export interface DesignImport {
  blocks: Block[];
  detected: Design | null;
  pageTitle: string;
  metaDescription: string;
  h1: string;
  summary: string;
  notes: string[];
}

const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const inner = (el: Element | null | undefined) => (el?.innerHTML ?? "").replace(/\s+/g, " ").trim();

export function detectDesign(doc: Document): Design | null {
  if (doc.querySelector('[class*="pv-"]')) return "pv";
  if (doc.querySelector(".kicker, .h-title, .hero-badges, section.block")) return "story";
  return null;
}

function isEmpty(el: Element): boolean {
  return !text(el) && !el.querySelector("img, svg, table, iframe");
}

/** Moves the children of a direct `.wrap` child up (story sections sit inside the template's main .wrap). */
function unwrap(el: Element): void {
  for (const child of Array.from(el.children)) {
    if (child.classList.contains("wrap")) child.replaceWith(...Array.from(child.childNodes));
  }
}

function faqFromPv(el: Element): Block {
  const items = Array.from(el.querySelectorAll(".pv-faq-item")).map((it) => ({
    question: inner(it.querySelector(".pv-faq-q-text")) || text(it.querySelector(".pv-faq-q")).replace(/^Q\s*/, ""),
    answer: inner(it.querySelector(".pv-faq-a")),
  }));
  return { id: newBlockId(), type: "faq", data: { label: inner(el.querySelector(".pv-label")), heading: inner(el.querySelector("h2")), items } };
}

function faqGeneric(el: Element): Block {
  const items = Array.from(el.querySelectorAll("details, .faq-item")).map((it) => {
    const q = it.querySelector("summary, h3, .faq-q, .question");
    const qHtml = inner(q);
    q?.remove();
    return { question: qHtml, answer: inner(it.querySelector(".faq-answer, .faq-a, .answer") ?? it) };
  });
  return { id: newBlockId(), type: "faq", data: { label: inner(el.querySelector(".kicker")), heading: inner(el.querySelector("h2")), items } };
}

export function importDesignHtml(html: string, design: Design): DesignImport {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const notes: string[] = [];
  const pageTitle = text(doc.querySelector("title"));
  const metaDescription = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
  const detected = detectDesign(doc);
  if (detected && detected !== design) {
    notes.push(`This HTML looks like the ${detected === "pv" ? "Visa Subclass / Occupation" : "Visa Solution / Success Story"} design, but this content type uses the other design. Check the preview.`);
  }

  const scripts = doc.querySelectorAll('script[type="application/ld+json"]').length;
  if (scripts) notes.push(`${scripts} schema script(s) removed. The CMS generates the schema automatically (FAQ, Article, Breadcrumb).`);
  if (doc.querySelector("style")) notes.push("The page's own CSS was ignored: the design's stylesheet is built into the website.");
  doc.querySelectorAll("script, style, link, meta, noscript, title").forEach((n) => n.remove());
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.parentNode?.removeChild(c));

  // Top-level sections, flattening the design's wrappers.
  const candidates: Element[] = [];
  for (const el of Array.from(doc.body.children)) {
    if (design === "pv" && el.classList.contains("pv-wrap")) candidates.push(...Array.from(el.children));
    else if (el.tagName === "MAIN") {
      for (const c of Array.from(el.children)) {
        if (c.classList.contains("wrap")) candidates.push(...Array.from(c.children));
        else candidates.push(c);
      }
    } else candidates.push(el);
  }

  const blocks: Block[] = [];
  let h1 = "";
  let hero = false;
  let sections = 0;
  let faqs = 0;
  for (const el of candidates) {
    if (el.matches(".contact-bar, .topbar, nav, footer")) {
      notes.push("The contact bar / page header was removed: the template adds it on every page.");
      continue;
    }
    if (isEmpty(el)) continue;
    const h1El = el.tagName === "H1" ? el : el.querySelector("h1");
    if (!hero && h1El) {
      hero = true;
      h1 = text(h1El);
      blocks.push({ id: newBlockId(), type: "hero", data: { html: el.outerHTML } });
      continue;
    }
    if (design === "pv" && el.querySelector(".pv-faq-item")) {
      blocks.push(faqFromPv(el));
      faqs++;
      continue;
    }
    if (design === "story" && el.querySelector("details, .faq-item")) {
      blocks.push(faqGeneric(el));
      faqs++;
      continue;
    }
    if (design === "story") unwrap(el);
    blocks.push({ id: newBlockId(), type: "section", data: { html: el.outerHTML } });
    sections++;
  }
  if (!hero) notes.push("No <h1> was found, so the template will use the post title as the H1.");

  const summary = `${hero ? "Hero + " : ""}${sections} section${sections === 1 ? "" : "s"}${faqs ? ` + FAQ (${blocks.filter((b) => b.type === "faq").reduce((n, b) => n + ((b.data.items as unknown[])?.length ?? 0), 0)} questions)` : ""}`;
  return { blocks, detected, pageTitle, metaDescription, h1, summary, notes: [...new Set(notes)] };
}
