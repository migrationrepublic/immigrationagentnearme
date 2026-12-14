import { escapeAttr } from "./text";
import { FILL_ICONS, STROKE_ICONS } from "./template-icons";

/**
 * Final pass over SANITIZED template HTML for speed, accessibility and crawlers
 * (Core Web Vitals: LCP, CLS; Lighthouse accessibility/best practices):
 *
 *  - Font Awesome <i class="fa-…"> → inline SVG (no icon font, no third-party CSS);
 *  - decorative SVGs hidden from screen readers;
 *  - images: alt always present, width/height from the media library (no layout
 *    shift), responsive srcset from stored variants, the hero image loads first
 *    (fetchpriority=high, never lazy), every other image lazy + async decode.
 *
 * Only attributes the CMS itself computes are added; input must already be sanitized.
 */

export interface ImageInfo {
  width: number | null;
  height: number | null;
  alt: string;
  /** Smaller stored copies for srcset (the original is added automatically). */
  variants: { url: string; width: number }[];
}

export interface TemplateOptimizeOptions {
  images?: Readonly<Record<string, ImageInfo>>;
  /** The first image is the likely LCP element (hero). */
  priorityFirst?: boolean;
  /** `sizes` for responsive images: the content column width of the design. */
  sizes?: string;
}

const attrRe = (name: string) => new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)`, "i");
const getAttr = (tag: string, name: string): string | null => {
  const m = attrRe(name).exec(tag);
  return m ? m[1].replace(/^["']|["']$/g, "") : null;
};
const hasAttr = (tag: string, name: string) => attrRe(name).test(tag) || new RegExp(`\\s${name}(?=[\\s/>])`, "i").test(tag);
const setAttr = (tag: string, name: string, value: string) => {
  const without = tag.replace(attrRe(name), "");
  return without.replace(/\s*\/?>$/, (end) => ` ${name}="${escapeAttr(value)}"${end.trim() === "/>" ? " />" : ">"}`);
};
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** <i class="fa-solid fa-angle-right" style="…"></i> → inline SVG (unknown icons are dropped). */
export function inlineIcons(html: string): string {
  return html.replace(/<i\b([^>]*)>\s*<\/i>/gi, (whole, attrs: string) => {
    const cls = getAttr(`<i${attrs}>`, "class") ?? "";
    if (!/\bfa-/.test(cls)) return whole;
    const name = cls
      .split(/\s+/)
      .map((c) => c.replace(/^fa-/, ""))
      .find((c) => STROKE_ICONS[c] || FILL_ICONS[c]);
    if (!name) return "";
    const style = getAttr(`<i${attrs}>`, "style");
    const styleAttr = style ? ` style="${escapeAttr(decode(style))}"` : "";
    if (FILL_ICONS[name]) {
      return `<svg class="tpl-icon" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false"${styleAttr}>${FILL_ICONS[name]}</svg>`;
    }
    return `<svg class="tpl-icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${styleAttr}>${STROKE_ICONS[name]}</svg>`;
  });
}

/** SVGs without an accessible name are decorative: hide them from screen readers. */
export function hideDecorativeSvgs(html: string): string {
  return html.replace(/<svg\b[^>]*>/gi, (tag) => {
    if (hasAttr(tag, "aria-hidden") || hasAttr(tag, "aria-label") || hasAttr(tag, "aria-labelledby") || hasAttr(tag, "role")) return tag;
    return setAttr(setAttr(tag, "aria-hidden", "true"), "focusable", "false");
  });
}

export function optimizeImages(html: string, opts: TemplateOptimizeOptions = {}): string {
  let first = !!opts.priorityFirst;
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    let out = tag;
    const src = decode(getAttr(tag, "src") ?? "");
    const info = src ? opts.images?.[src] : undefined;
    if (!hasAttr(out, "alt")) out = setAttr(out, "alt", info?.alt ?? "");
    if (info?.width && info.height && !hasAttr(out, "width") && !hasAttr(out, "height")) {
      out = setAttr(setAttr(out, "width", String(info.width)), "height", String(info.height));
    }
    if (info?.variants.length && info.width && !hasAttr(out, "srcset")) {
      const set = [...info.variants.filter((v) => v.width < (info.width as number)), { url: src, width: info.width }]
        .sort((a, b) => a.width - b.width)
        .map((v) => `${v.url} ${v.width}w`)
        .join(", ");
      out = setAttr(out, "srcset", set);
      out = setAttr(out, "sizes", opts.sizes ?? "100vw");
    }
    if (first) {
      first = false;
      out = out.replace(attrRe("loading"), "");
      out = setAttr(setAttr(out, "fetchpriority", "high"), "decoding", "async");
    } else {
      if (!hasAttr(out, "loading")) out = setAttr(out, "loading", "lazy");
      if (!hasAttr(out, "decoding")) out = setAttr(out, "decoding", "async");
    }
    return out;
  });
}

export function optimizeTemplateHtml(html: string, opts: TemplateOptimizeOptions = {}): string {
  return optimizeImages(hideDecorativeSvgs(inlineIcons(html)), opts);
}

/** Every <img src> in HTML (to look up sizes and variants before rendering). */
export function imageSources(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = getAttr(m[0], "src");
    if (src) out.add(decode(src));
  }
  return [...out];
}
