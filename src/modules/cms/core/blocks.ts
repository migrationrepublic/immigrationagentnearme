import { sanitizeHtml, sanitizeInline, isSafeUrl } from "./sanitizer";
import { countWords, escapeAttr, escapeHtml, readingTime, slugifyHeading, stripTags } from "./text";
import type { Block } from "./types";

/** Block types, their labels and default data (spec §7.4.2). */
export const BLOCK_TYPES: { type: string; label: string; adminOnly?: boolean; designOnly?: boolean; defaults: () => Record<string, unknown> }[] = [
  { type: "paragraph", label: "Paragraph", defaults: () => ({ text: "" }) },
  { type: "heading", label: "Heading", defaults: () => ({ level: 2, text: "" }) },
  { type: "list", label: "List", defaults: () => ({ style: "unordered", items: [""] }) },
  { type: "table", label: "Table", defaults: () => ({ withHeaderRow: true, caption: "", content: [["", ""], ["", ""]] }) },
  { type: "image", label: "Image", defaults: () => ({ url: "", alt: "", caption: "", isDecorative: false, width: null, height: null, mediaId: null }) },
  { type: "gallery", label: "Gallery", defaults: () => ({ images: [] }) },
  { type: "quote", label: "Quote", defaults: () => ({ text: "", caption: "" }) },
  { type: "callout", label: "Callout / note", defaults: () => ({ tone: "info", title: "", text: "" }) },
  { type: "key_takeaways", label: "Key takeaways", defaults: () => ({ title: "Key Takeaways", items: [""] }) },
  { type: "faq", label: "FAQ", defaults: () => ({ heading: "Frequently Asked Questions", items: [{ question: "", answer: "" }, { question: "", answer: "" }] }) },
  { type: "steps", label: "Steps (how-to)", defaults: () => ({ title: "Steps", steps: [{ name: "", text: "" }] }) },
  { type: "toc", label: "Table of contents", defaults: () => ({}) },
  { type: "code", label: "Code", defaults: () => ({ code: "", language: "" }) },
  { type: "video", label: "Video link", defaults: () => ({ url: "", title: "" }) },
  { type: "divider", label: "Divider", defaults: () => ({}) },
  { type: "button", label: "Button / call to action", defaults: () => ({ text: "", url: "" }) },
  { type: "custom_html", label: "Custom HTML", adminOnly: true, defaults: () => ({ html: "" }) },
  // Template designs (Visa Subclass, Occupation, Visa Solution, Success Story, …)
  { type: "hero", label: "Hero (page heading / H1)", designOnly: true, defaults: () => ({ html: "" }) },
  { type: "section", label: "Design section", designOnly: true, defaults: () => ({ html: "" }) },
];

/** The two template designs (see core/templates.ts for which content type uses which). */
export type Design = "pv" | "story";

/** Blocks that are rendered in the design's own markup (everything else is wrapped). */
const DESIGN_NATIVE = new Set(["section", "faq", "hero"]);

export const TOC_PLACEHOLDER = "<!-- TOC_PLACEHOLDER -->";

const str = (v: unknown) => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

export function isVideoUrl(url: string): boolean {
  return /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)\//i.test(url);
}

export interface RenderedHeading {
  level: number;
  text: string;
  id: string;
}

export interface RenderResult {
  html: string;
  wordCount: number;
  readingTimeMin: number;
  headings: RenderedHeading[];
}

/** Classic-editor body: exactly one raw_html block. */
export function isClassicBody(blocks: Block[]): boolean {
  return blocks.length === 0 || (blocks.length === 1 && blocks[0].type === "raw_html");
}

class IdRegistry {
  private used = new Map<string, number>();
  take(base: string): string {
    const b = base || "section";
    const n = this.used.get(b) ?? 0;
    this.used.set(b, n + 1);
    return n === 0 ? b : `${b}-${n + 1}`;
  }
  reserve(id: string) {
    this.used.set(id, Math.max(this.used.get(id) ?? 0, 1));
  }
}

/** Gives every H2–H4 in sanitized HTML a unique id (keeps valid existing ids). */
function addHeadingIds(html: string, ids: IdRegistry, out: RenderedHeading[]): string {
  return html.replace(/<h([2-4])((?:\s[^>]*)?)>([\s\S]*?)<\/h\1>/gi, (_m, lvl: string, attrs: string, inner: string) => {
    const existing = /\bid="([^"]*)"/.exec(attrs)?.[1];
    let id: string;
    if (existing && /^[a-z0-9][a-z0-9_-]*$/i.test(existing)) {
      id = ids.take(existing);
    } else {
      id = ids.take(slugifyHeading(inner));
    }
    const rest = attrs.replace(/\s*\bid="[^"]*"/, "");
    out.push({ level: Number(lvl), text: stripTags(inner), id });
    return `<h${lvl} id="${escapeAttr(id)}"${rest}>${inner}</h${lvl}>`;
  });
}

export function renderToc(headings: RenderedHeading[]): string {
  const items = headings.filter((h) => h.level === 2 || h.level === 3);
  if (!items.length) return "";
  const lis = items
    .map((h) => `<li class="toc-item toc-level-${h.level}"><a href="#${escapeAttr(h.id)}">${escapeHtml(h.text)}</a></li>`)
    .join("");
  return `<nav class="toc"><p class="toc-title">Table of Contents</p><ol class="toc-list">${lis}</ol></nav>`;
}

function renderFaqItems(items: Record<string, unknown>[], design: Design | undefined, ids: IdRegistry, headings: RenderedHeading[]): string {
  return items
    .map((i) => {
      const q = sanitizeInline(str(i.question)).trim();
      const a = sanitizeInline(str(i.answer));
      const qid = ids.take(slugifyHeading(q));
      headings.push({ level: 3, text: stripTags(q), id: qid });
      if (design === "pv") {
        // The question is a real <h3> (outline, screen readers, answer engines); CSS keeps the design.
        return `<div class="pv-faq-item"><div class="pv-faq-q"><div class="pv-faq-q-icon" aria-hidden="true">Q</div><h3 class="pv-faq-q-text" id="${escapeAttr(qid)}">${q}</h3></div><div class="pv-faq-a">${a}</div></div>`;
      }
      return design === "story"
        ? `<details class="faq-item"><summary><h3 id="${escapeAttr(qid)}">${q}</h3></summary><div class="faq-answer"><p>${a}</p></div></details>`
        : `<div class="faq-item"><h3 id="${escapeAttr(qid)}">${q}</h3><div class="faq-answer"><p>${a}</p></div></div>`;
    })
    .join("");
}

function renderBlock(block: Block, ids: IdRegistry, headings: RenderedHeading[], design?: Design): string {
  const d = block.data ?? {};
  switch (block.type) {
    case "hero": {
      // With a design the template renders the hero (it holds the page's single H1).
      // Without one (SEO analysis, links, word count) the hero's intro text, images
      // and links still count; only its H1 is left out (checked via Custom H1).
      if (design) return "";
      const html = sanitizeHtml(str(d.html).replace(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi, ""), { design: true });
      return html.trim() ? addHeadingIds(html, ids, headings) : "";
    }
    case "section": {
      const html = sanitizeHtml(str(d.html), { design: true });
      return html.trim() ? addHeadingIds(html, ids, headings) : "";
    }
    case "paragraph": {
      const t = sanitizeInline(str(d.text)).trim();
      return t ? `<p>${t}</p>` : "";
    }
    case "heading": {
      const level = Math.min(4, Math.max(2, Number(d.level) || 2));
      const inner = sanitizeInline(str(d.text)).trim();
      if (!inner) return "";
      const id = ids.take(str(d.anchorId) && /^[a-z0-9-]+$/.test(str(d.anchorId)) ? str(d.anchorId) : slugifyHeading(inner));
      headings.push({ level, text: stripTags(inner), id });
      return `<h${level} id="${escapeAttr(id)}">${inner}</h${level}>`;
    }
    case "list": {
      const items = arr(d.items).map((x) => sanitizeInline(str(x)).trim()).filter(Boolean);
      if (!items.length) return "";
      const ordered = d.style === "ordered";
      const start = ordered && Number(d.start) > 1 ? ` start="${Number(d.start)}"` : "";
      return `<${ordered ? "ol" : "ul"}${start}>${items.map((i) => `<li>${i}</li>`).join("")}</${ordered ? "ol" : "ul"}>`;
    }
    case "table": {
      const rows = arr<unknown[]>(d.content).map((r) => arr(r).map((c) => sanitizeInline(str(c))));
      if (!rows.length) return "";
      const head = d.withHeaderRow !== false && rows.length > 1 ? rows[0] : null;
      const body = head ? rows.slice(1) : rows;
      const caption = str(d.caption).trim() ? `<caption>${sanitizeInline(str(d.caption))}</caption>` : "";
      const thead = head ? `<thead><tr>${head.map((c) => `<th scope="col">${c}</th>`).join("")}</tr></thead>` : "";
      const tbody = `<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>`;
      return `<table>${caption}${thead}${tbody}</table>`;
    }
    case "image": {
      const url = str(d.url);
      if (!url || !isSafeUrl(url)) return "";
      const alt = d.isDecorative ? "" : str(d.alt);
      const w = num(d.width);
      const h = num(d.height);
      const size = `${w ? ` width="${w}"` : ""}${h ? ` height="${h}"` : ""}`;
      const cap = str(d.caption).trim() ? `<figcaption>${sanitizeInline(str(d.caption))}</figcaption>` : "";
      return `<figure><img src="${escapeAttr(url)}" alt="${escapeAttr(alt)}"${size} loading="lazy" decoding="async">${cap}</figure>`;
    }
    case "gallery": {
      const imgs = arr<Record<string, unknown>>(d.images).filter((i) => str(i.url) && isSafeUrl(str(i.url)));
      if (!imgs.length) return "";
      return `<figure class="gallery">${imgs
        .map((i) => `<img src="${escapeAttr(str(i.url))}" alt="${escapeAttr(str(i.alt))}" loading="lazy" decoding="async">`)
        .join("")}</figure>`;
    }
    case "quote": {
      const t = sanitizeInline(str(d.text)).trim();
      if (!t) return "";
      const cite = str(d.caption).trim() ? `<cite>${sanitizeInline(str(d.caption))}</cite>` : "";
      return `<blockquote><p>${t}</p>${cite}</blockquote>`;
    }
    case "callout": {
      const tone = ["info", "warning", "success"].includes(str(d.tone)) ? str(d.tone) : "info";
      const t = sanitizeInline(str(d.text)).trim();
      if (!t && !str(d.title).trim()) return "";
      const title = str(d.title).trim() ? `<p class="callout-title"><strong>${sanitizeInline(str(d.title))}</strong></p>` : "";
      return `<aside class="callout callout-${tone}">${title}${t ? `<p>${t}</p>` : ""}</aside>`;
    }
    case "key_takeaways": {
      const items = arr(d.items).map((x) => sanitizeInline(str(x)).trim()).filter(Boolean);
      if (!items.length) return "";
      return `<aside class="key-takeaways"><p class="key-takeaways-title"><strong>${escapeHtml(str(d.title) || "Key Takeaways")}</strong></p><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul></aside>`;
    }
    case "faq": {
      const items = arr<Record<string, unknown>>(d.items).filter((i) => str(i.question).trim() || str(i.answer).trim());
      if (!items.length) return "";
      // The heading may carry inline markup from the design (e.g. a highlighted <span>).
      const headingHtml = sanitizeInline(str(d.heading)).trim() || "Frequently Asked Questions";
      const headingText = stripTags(headingHtml);
      const label = sanitizeInline(str(d.label)).trim();
      const hid = ids.take(slugifyHeading(headingText));
      headings.push({ level: 2, text: headingText, id: hid });
      const qs = renderFaqItems(items, design, ids, headings);
      if (design === "pv") {
        return `<div class="pv-section">${label ? `<p class="pv-label">${label}</p>` : ""}<h2 class="pv-h2" id="${escapeAttr(hid)}">${headingHtml}</h2><div class="pv-underline"></div><div class="pv-faq">${qs}</div></div>`;
      }
      if (design === "story") {
        return `<section class="block faq-block">${label ? `<div class="kicker">${label}</div>` : ""}<h2 class="h-title" id="${escapeAttr(hid)}">${headingHtml}</h2><div class="faq-list">${qs}</div></section>`;
      }
      return `<section class="faq"><h2 id="${escapeAttr(hid)}">${headingHtml}</h2>${qs}</section>`;
    }
    case "steps": {
      const steps = arr<Record<string, unknown>>(d.steps).filter((s) => str(s.name).trim() || str(s.text).trim());
      if (!steps.length) return "";
      const title = str(d.title).trim() || "Steps";
      const hid = ids.take(slugifyHeading(title));
      headings.push({ level: 2, text: title, id: hid });
      return `<section class="howto"><h2 id="${escapeAttr(hid)}">${escapeHtml(title)}</h2><ol class="steps">${steps
        .map((s) => `<li>${str(s.name).trim() ? `<strong>${sanitizeInline(str(s.name))}</strong> ` : ""}${sanitizeInline(str(s.text))}</li>`)
        .join("")}</ol></section>`;
    }
    case "toc":
      return TOC_PLACEHOLDER;
    case "code": {
      const code = str(d.code);
      if (!code.trim()) return "";
      const lang = /^[a-z0-9+#-]{1,20}$/i.test(str(d.language)) ? ` class="language-${str(d.language).toLowerCase()}"` : "";
      return `<pre><code${lang}>${escapeHtml(code)}</code></pre>`;
    }
    case "video": {
      const url = str(d.url);
      if (!isVideoUrl(url)) return "";
      return `<p class="video-link"><a href="${escapeAttr(url)}">${escapeHtml(str(d.title) || url)}</a></p>`;
    }
    case "divider":
      return "<hr>";
    case "button": {
      const url = str(d.url);
      if (!url || !isSafeUrl(url) || !str(d.text).trim()) return "";
      return `<p class="cta-button"><a class="cta-link" href="${escapeAttr(url)}">${escapeHtml(str(d.text))}</a></p>`;
    }
    case "custom_html":
    case "raw_html": {
      const html = sanitizeHtml(str(d.html));
      return addHeadingIds(html, ids, headings);
    }
    default:
      return ""; // unknown blocks are preserved in body_json but not rendered
  }
}

/**
 * Renders blocks to sanitized HTML (spec §10). With a `design`, FAQ blocks use
 * the design's markup and runs of ordinary blocks are wrapped in a design
 * section so they look like the rest of the page. The hero is never part of the
 * body (the template renders it).
 */
export function renderBlocksToHtml(blocks: Block[], opts: { design?: Design } = {}): RenderResult {
  const ids = new IdRegistry();
  const headings: RenderedHeading[] = [];
  const design = opts.design;
  let parts: string[];
  if (!design) {
    parts = (blocks ?? []).map((b) => renderBlock(b, ids, headings)).filter(Boolean);
  } else {
    parts = [];
    let group: string[] = [];
    const flush = () => {
      const inner = group.join("\n").trim();
      if (inner) parts.push(design === "pv" ? `<div class="pv-section pv-prose">${inner}</div>` : `<section class="block prose-block">${inner}</section>`);
      group = [];
    };
    for (const b of blocks ?? []) {
      const html = renderBlock(b, ids, headings, design);
      if (!html) continue;
      if (DESIGN_NATIVE.has(b.type)) {
        flush();
        parts.push(html);
      } else group.push(html);
    }
    flush();
  }
  if (parts.some((p) => p.includes(TOC_PLACEHOLDER))) {
    const toc = renderToc(headings);
    parts = parts.map((p) => p.split(TOC_PLACEHOLDER).join(toc)).filter(Boolean);
  }
  const html = parts.join("\n");
  const wordCount = countWords(stripTags(html));
  return { html, wordCount, readingTimeMin: readingTime(wordCount), headings };
}

/** Inserts an automatic TOC before the first H2 (public rendering, spec §10). */
export function insertAutoToc(html: string, minH2: number): string {
  if (minH2 <= 0 || /class="toc"/.test(html)) return html;
  const headings: RenderedHeading[] = [];
  const re = /<h([23])\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) headings.push({ level: Number(m[1]), id: m[2], text: stripTags(m[3]) });
  if (headings.filter((h) => h.level === 2).length < minH2) return html;
  const idx = html.search(/<h2\b/i);
  return idx < 0 ? html : html.slice(0, idx) + renderToc(headings) + html.slice(idx);
}

// ── Helpers used by schema, checks and the editor ───────────────────────────
export function faqItems(blocks: Block[]): { question: string; answer: string }[] {
  return blocks
    .filter((b) => b.type === "faq")
    .flatMap((b) => arr<Record<string, unknown>>(b.data?.items))
    .map((i) => ({ question: stripTags(str(i.question)).trim(), answer: stripTags(str(i.answer)).trim() }))
    .filter((i) => i.question && i.answer);
}

export function stepItems(blocks: Block[]): { name: string; text: string }[] {
  return blocks
    .filter((b) => b.type === "steps")
    .flatMap((b) => arr<Record<string, unknown>>(b.data?.steps))
    .map((s) => ({ name: stripTags(str(s.name)).trim(), text: stripTags(str(s.text)).trim() }))
    .filter((s) => s.name || s.text);
}

export interface BlockIssue {
  code: string;
  message: string;
  blocking: boolean;
}

/** Content problems the pre-publish checks and the editor share. */
export function blockIssues(blocks: Block[]): BlockIssue[] {
  const issues: BlockIssue[] = [];
  for (const b of blocks) {
    if (b.type === "heading" && !stripTags(str(b.data?.text)).trim()) {
      issues.push({ code: "heading_empty", message: "There is an empty heading.", blocking: false });
    }
    if (b.type === "faq") {
      for (const i of arr<Record<string, unknown>>(b.data?.items)) {
        if (!stripTags(str(i.question)).trim() || !stripTags(str(i.answer)).trim()) {
          issues.push({ code: "faq_empty_item", message: "An FAQ item has an empty question or answer.", blocking: true });
          break;
        }
      }
    }
    if (b.type === "steps") {
      for (const s of arr<Record<string, unknown>>(b.data?.steps)) {
        if (!stripTags(str(s.text)).trim()) {
          issues.push({ code: "steps_empty_item", message: "A step has an empty description.", blocking: true });
          break;
        }
      }
    }
  }
  return issues;
}

/** Heading outline warnings (spec §7.4.2). */
export function headingWarnings(headings: { level: number; text: string }[], keyword = ""): string[] {
  const w: string[] = [];
  let prev = 1;
  const seen = new Set<string>();
  headings.forEach((h, idx) => {
    if (idx === 0 && h.level !== 2) w.push("The first heading should be an H2.");
    if (h.level > prev + 1 && idx > 0) w.push(`"${h.text}" skips a heading level (H${prev} → H${h.level}).`);
    if (h.text.length > 90) w.push(`"${h.text.slice(0, 40)}…" is longer than 90 characters.`);
    const k = h.text.toLowerCase();
    if (seen.has(k)) w.push(`The heading "${h.text}" is repeated.`);
    seen.add(k);
    prev = h.level;
  });
  if (keyword) {
    const sub = headings.filter((h) => h.level === 2 || h.level === 3);
    const kw = keyword.toLowerCase();
    if (sub.length >= 4 && sub.filter((h) => h.text.toLowerCase().includes(kw)).length / sub.length > 0.75) {
      w.push("The focus keyword is in more than 75% of H2/H3 headings (possible keyword stuffing).");
    }
  }
  return w;
}

/** Wraps a classic HTML body as the single raw_html block. */
export const classicBody = (html: string): Block[] => [{ type: "raw_html", data: { html, classic: true } }];
