"use client";

import type { Block } from "@/modules/cms/core/types";

/**
 * Paste cleaner (spec §7.4.1, §7.4.2). Runs in the browser with DOMParser.
 * Keeps headings, lists, tables, links, bold and italic; drops styles, fonts,
 * classes, comments, empty paragraphs and tracking parameters. H1 becomes H2.
 * The server sanitizes again on save, so this is about tidiness, not safety.
 */

const DROP = new Set(["SCRIPT", "STYLE", "META", "LINK", "IFRAME", "OBJECT", "EMBED", "FORM", "TITLE", "NOSCRIPT", "SVG", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "HEAD"]);
const UNWRAP = new Set(["SPAN", "FONT", "O:P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "CENTER"]);
const KEEP_ATTRS: Record<string, string[]> = { A: ["href", "target", "rel", "title"], IMG: ["src", "alt", "width", "height"], TD: ["colspan", "rowspan"], TH: ["colspan", "rowspan", "scope"], OL: ["start"] };
const TRACKING = /^(utm_[a-z_]+|gclid|fbclid|mc_[a-z_]+|msclkid)$/i;

export function stripTracking(href: string): string {
  try {
    const u = new URL(href, "https://placeholder.invalid");
    let changed = false;
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING.test(k)) {
        u.searchParams.delete(k);
        changed = true;
      }
    }
    if (!changed) return href;
    const out = u.toString();
    return out.startsWith("https://placeholder.invalid") ? out.slice("https://placeholder.invalid".length) : out;
  } catch {
    return href;
  }
}

export interface CleanResult {
  html: string;
  removed: string[];
}

export function cleanPastedHtml(input: string): CleanResult {
  const doc = new DOMParser().parseFromString(`<body>${input}</body>`, "text/html");
  const removed = new Set<string>();

  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        removed.add("comments");
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (DROP.has(tag)) {
        el.remove();
        removed.add(tag.toLowerCase() === "style" ? "styles" : `${tag.toLowerCase()} elements`);
        continue;
      }
      walk(el);
      if (UNWRAP.has(tag)) {
        if (tag === "DIV" && el.parentNode === doc.body && el.textContent?.trim()) {
          const p = doc.createElement("p");
          p.innerHTML = el.innerHTML;
          el.replaceWith(p);
          continue;
        }
        if (tag === "FONT") removed.add("fonts");
        el.replaceWith(...Array.from(el.childNodes));
        continue;
      }
      let target: HTMLElement = el;
      if (tag === "H1" || tag === "H5" || tag === "H6") {
        const h = doc.createElement(tag === "H1" ? "h2" : "h4");
        h.innerHTML = el.innerHTML;
        el.replaceWith(h);
        target = h;
        if (tag === "H1") removed.add("H1 headings (converted to H2)");
      }
      if (tag === "B") target = rename(doc, el, "strong");
      if (tag === "I") target = rename(doc, el, "em");
      const keep = KEEP_ATTRS[target.tagName.toUpperCase()] ?? [];
      for (const attr of Array.from(target.attributes)) {
        if (!keep.includes(attr.name.toLowerCase())) {
          if (attr.name === "style") removed.add("inline styles");
          else if (attr.name === "class") removed.add("classes");
          target.removeAttribute(attr.name);
        }
      }
      if (target.tagName === "A") {
        const href = target.getAttribute("href") ?? "";
        if (/^(javascript|data|vbscript):/i.test(href.trim())) target.removeAttribute("href");
        else if (href) {
          const clean = stripTracking(href);
          if (clean !== href) removed.add("tracking parameters");
          target.setAttribute("href", clean);
        }
      }
      if (target.tagName === "P" && !target.textContent?.replace(/ /g, " ").trim() && !target.querySelector("img")) {
        target.remove();
        removed.add("empty paragraphs");
      }
    }
  };
  walk(doc.body);
  return { html: doc.body.innerHTML.trim(), removed: [...removed] };
}

function rename(doc: Document, el: HTMLElement, tag: string): HTMLElement {
  const n = doc.createElement(tag);
  n.innerHTML = el.innerHTML;
  el.replaceWith(n);
  return n;
}

const uid = () => Math.random().toString(36).slice(2, 10);

/** Turns cleaned HTML into blocks (classic → blocks, rich paste into a paragraph). */
export function htmlToBlocks(html: string): Block[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const blocks: Block[] = [];
  let inline = "";
  const flush = () => {
    if (inline.trim()) blocks.push({ id: uid(), type: "paragraph", data: { text: inline.trim() } });
    inline = "";
  };
  for (const node of Array.from(doc.body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      inline += (node.textContent ?? "").replace(/</g, "&lt;");
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (["STRONG", "EM", "A", "U", "S", "CODE", "SUP", "SUB", "BR"].includes(tag)) {
      inline += el.outerHTML;
      continue;
    }
    flush();
    if (tag === "P") blocks.push({ id: uid(), type: "paragraph", data: { text: el.innerHTML.trim() } });
    else if (/^H[1-6]$/.test(tag)) {
      const level = Math.min(4, Math.max(2, Number(tag[1])));
      blocks.push({ id: uid(), type: "heading", data: { level, text: el.innerHTML.trim() } });
    } else if (tag === "UL" || tag === "OL") {
      const items = Array.from(el.children)
        .filter((c) => c.tagName === "LI")
        .map((li) => li.innerHTML.trim());
      blocks.push({ id: uid(), type: "list", data: { style: tag === "OL" ? "ordered" : "unordered", items: items.length ? items : [""] } });
    } else if (tag === "TABLE") {
      const rows = Array.from(el.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => c.innerHTML.trim()));
      blocks.push({ id: uid(), type: "table", data: { withHeaderRow: !!el.querySelector("th"), caption: el.querySelector("caption")?.textContent ?? "", content: rows.length ? rows : [["", ""]] } });
    } else if (tag === "BLOCKQUOTE") {
      blocks.push({ id: uid(), type: "quote", data: { text: el.innerHTML.replace(/<\/?p[^>]*>/g, " ").trim(), caption: "" } });
    } else if (tag === "PRE") {
      blocks.push({ id: uid(), type: "code", data: { code: el.textContent ?? "", language: "" } });
    } else if (tag === "HR") {
      blocks.push({ id: uid(), type: "divider", data: {} });
    } else if (tag === "IMG" || tag === "FIGURE") {
      const img = tag === "IMG" ? el : el.querySelector("img");
      if (img) {
        blocks.push({
          id: uid(),
          type: "image",
          data: {
            url: img.getAttribute("src") ?? "",
            alt: img.getAttribute("alt") ?? "",
            caption: el.querySelector("figcaption")?.textContent ?? "",
            isDecorative: false,
            width: Number(img.getAttribute("width")) || null,
            height: Number(img.getAttribute("height")) || null,
            mediaId: null,
          },
        });
      }
    } else if (el.textContent?.trim()) {
      blocks.push({ id: uid(), type: "paragraph", data: { text: el.innerHTML.trim() } });
    }
  }
  flush();
  return blocks;
}

export const newBlockId = uid;
