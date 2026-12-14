import { decodeEntities, escapeAttr, escapeHtml } from "./text";

/**
 * Zero-dependency allowlist HTML sanitizer (spec §10). Works in the browser and
 * on the server. Everything not explicitly allowed is removed.
 */

const ALLOWED = new Set([
  "p", "h2", "h3", "h4", "ul", "ol", "li", "a", "strong", "em", "u", "s", "code", "pre", "blockquote", "cite",
  "figure", "figcaption", "img", "picture", "source", "table", "thead", "tbody", "tr", "th", "td", "caption",
  "br", "hr", "sup", "sub", "nav", "section", "aside", "details", "summary", "span", "div", "time",
]);
const ALIASES: Record<string, string> = { b: "strong", i: "em", strike: "s", del: "s", h1: "h2", h5: "h4", h6: "h4" };
const DROP_WITH_CONTENT = new Set([
  "script", "style", "iframe", "object", "embed", "form", "noscript", "template", "svg", "math", "textarea", "select", "button",
]);
const VOID = new Set(["br", "hr", "img", "source"]);
const ATTRS = new Set([
  "href", "src", "srcset", "sizes", "alt", "width", "height", "loading", "decoding", "title", "id", "class", "rel",
  "target", "scope", "colspan", "rowspan", "datetime", "data-nosnippet", "tabindex", "role",
]);
const URL_ATTRS = new Set(["href", "src"]);

// ── Design mode (template sections pasted from the design HTML) ──────────────
// Adds safe SVG icons, inline styles (allowlisted properties only), <i> icons
// and a few layout elements. Never scripts, event handlers or url() values.
const DESIGN_TAGS = new Set(["header", "main", "article", "footer", "i", "small", "mark"]);
const SVG_TAGS = new Set([
  "svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop", "title", "desc",
]);
const SVG_ATTRS = new Set([
  "viewbox", "xmlns", "fill", "fill-rule", "fill-opacity", "clip-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
  "stroke-dasharray", "stroke-opacity", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "points", "offset",
  "stop-color", "stop-opacity", "gradientunits", "gradienttransform", "transform", "opacity", "preserveaspectratio", "focusable",
]);
const STYLE_PROP =
  /^(color|background|background-color|margin(-(top|right|bottom|left))?|padding(-(top|right|bottom|left))?|font(-(size|weight|style|family))?|text-(align|decoration|transform)|line-height|letter-spacing|display|vertical-align|(max-|min-)?(width|height)|border(-(top|right|bottom|left))?(-(width|style|color))?|border-radius|gap|flex(-(direction|wrap|grow|shrink|basis))?|align-(items|self)|justify-content|grid-template-columns|opacity|white-space|list-style(-type)?|box-shadow|overflow(-[xy])?|position|top|right|bottom|left|z-index|transform|transition|grid(-[a-z-]+)?|object-fit|object-position|text-shadow|cursor|float|clear|word-break|overflow-wrap|align-content|place-[a-z]+|order|visibility|font-variant|text-indent|border-collapse|border-spacing|aspect-ratio|inset)$/;
const BAD_STYLE_VALUE = /url\s*\(|expression|javascript:|behavior|[<>\\{}@]|\/\*/i;

/** Keeps only allowlisted CSS declarations with harmless values. */
export function sanitizeStyle(raw: string): string {
  return raw
    .split(";")
    .map((d) => {
      const idx = d.indexOf(":");
      if (idx < 1) return "";
      const prop = d.slice(0, idx).trim().toLowerCase();
      const value = d.slice(idx + 1).trim();
      if (!STYLE_PROP.test(prop) || !value || value.length > 200 || BAD_STYLE_VALUE.test(value)) return "";
      if (prop === "position" && /fixed|sticky/i.test(value)) return ""; // no page-covering overlays
      return `${prop}: ${value}`;
    })
    .filter(Boolean)
    .join("; ");
}

/** http, https, mailto, tel or relative — checked after decoding entities and stripping control characters. */
export function isSafeUrl(raw: string): boolean {
  const v = decodeEntities(raw).replace(/[\u0000-\u001f\u007f\s]+/g, "").toLowerCase();
  if (!v) return true;
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(v);
  if (!scheme) return true; // relative, anchor, query
  return ["http", "https", "mailto", "tel"].includes(scheme[1]);
}

function parseAttrs(src: string): [string, string][] {
  const out: [string, string][] = [];
  const re = /([^\s=/>]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) out.push([m[1].toLowerCase(), m[3] ?? m[4] ?? m[5] ?? ""]);
  return out;
}

function cleanAttrs(tag: string, raw: string, design = false): string {
  const kept: [string, string][] = [];
  let targetBlank = false;
  let rel = "";
  const svg = design && SVG_TAGS.has(tag);
  for (const [name, value] of parseAttrs(raw)) {
    if (design && name === "style") {
      const css = sanitizeStyle(decodeEntities(value));
      if (css) kept.push(["style", css]);
      continue;
    }
    if (svg && SVG_ATTRS.has(name)) {
      const v = decodeEntities(value);
      // Paint servers may only reference a gradient in the same document.
      if (/url\s*\(/i.test(v) && !/^url\(\s*#[\w-]+\s*\)$/i.test(v.trim())) continue;
      if (/javascript:|expression/i.test(v)) continue;
      kept.push([name, v]);
      continue;
    }
    const allowed =
      ATTRS.has(name) ||
      name.startsWith("aria-") ||
      (name === "start" && tag === "ol") ||
      (name === "type" && (tag === "ol" || tag === "source"));
    if (!allowed || name.startsWith("on")) continue;
    const v = decodeEntities(value);
    if (URL_ATTRS.has(name) && !isSafeUrl(v)) continue;
    if (name === "srcset" && v.split(",").some((part) => !isSafeUrl(part.trim().split(/\s+/)[0] ?? ""))) continue;
    if (name === "target") {
      if (v === "_blank") targetBlank = true;
      continue; // re-added below together with rel="noopener"
    }
    if (name === "rel") {
      rel = v;
      continue;
    }
    kept.push([name, v]);
  }
  if (tag === "a") {
    if (targetBlank) {
      kept.push(["target", "_blank"]);
      const parts = new Set(rel.split(/\s+/).filter(Boolean));
      parts.add("noopener");
      rel = [...parts].join(" ");
    }
    if (rel) kept.push(["rel", rel]);
  }
  return kept.map(([n, v]) => ` ${n}="${escapeAttr(v)}"`).join("");
}

export interface SanitizeOptions {
  /** Keep <!-- TOC_PLACEHOLDER --> (needed by the renderer). Default true. */
  keepTocPlaceholder?: boolean;
  /** Design sections: SVG icons, allowlisted inline styles, <i> icons, header/main/article. */
  design?: boolean;
  /** Keep <h1> (only the template hero, which holds the page's single H1). */
  allowH1?: boolean;
}

export function sanitizeHtml(input: string, opts: SanitizeOptions = {}): string {
  const keepToc = opts.keepTocPlaceholder ?? true;
  const design = !!opts.design;
  const html = input ?? "";
  let out = "";
  const stack: string[] = [];
  let i = 0;
  let dropDepth = 0;
  let dropTag = "";

  const tokenRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(html))) {
    const text = html.slice(i, m.index);
    if (!dropDepth && text) out += escapeHtml(decodeEntities(text));
    i = tokenRe.lastIndex;
    const token = m[0];

    if (token.startsWith("<!--")) {
      if (!dropDepth && keepToc && /^<!--\s*TOC_PLACEHOLDER\s*-->$/.test(token)) out += "<!-- TOC_PLACEHOLDER -->";
      continue;
    }
    const closing = token.startsWith("</");
    let tag = m[1].toLowerCase();

    if (dropDepth) {
      if (tag === dropTag) dropDepth += closing ? -1 : token.endsWith("/>") ? 0 : 1;
      continue;
    }
    if (DROP_WITH_CONTENT.has(tag) && !(design && tag === "svg")) {
      if (!closing && !token.endsWith("/>")) {
        dropDepth = 1;
        dropTag = tag;
      }
      continue;
    }
    if (!(opts.allowH1 && tag === "h1") && !(design && (tag === "i" || SVG_TAGS.has(tag)))) tag = ALIASES[tag] ?? tag;
    const allowedTag = ALLOWED.has(tag) || (opts.allowH1 && tag === "h1") || (design && (DESIGN_TAGS.has(tag) || SVG_TAGS.has(tag)));
    if (!allowedTag) continue; // drop the tag, keep its content

    if (closing) {
      const idx = stack.lastIndexOf(tag);
      if (idx === -1) continue;
      while (stack.length > idx) out += `</${stack.pop()}>`;
      continue;
    }
    const attrs = cleanAttrs(tag, (m[2] ?? "").replace(/\/\s*$/, ""), design);
    if (design && SVG_TAGS.has(tag) && token.endsWith("/>")) {
      out += `<${tag}${attrs}/>`; // self-closing is valid inside SVG
      continue;
    }
    out += `<${tag}${attrs}>`;
    if (!VOID.has(tag)) stack.push(tag);
  }
  if (!dropDepth) out += escapeHtml(decodeEntities(html.slice(i)));
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/** Inline-only sanitizer for rich text fields inside blocks. */
const INLINE = new Set(["strong", "em", "u", "s", "code", "sup", "sub", "a", "br", "span"]);
export function sanitizeInline(input: string): string {
  const full = sanitizeHtml(input, { keepTocPlaceholder: false });
  return full.replace(/<\/?([a-z0-9]+)\b[^>]*>/g, (t, tag: string) => (INLINE.has(tag) ? t : ""));
}
