/** Text helpers shared by the renderer, the scoring engines and the server (browser-safe). */

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™",
  "#8217": "’", "#8216": "‘", "#8220": "“", "#8221": "”", "#8211": "–", "#8212": "—",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z0-9]+);/gi, (m, code: string) => {
    const c = code.toLowerCase();
    if (c.startsWith("#x")) {
      const n = parseInt(c.slice(2), 16);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    if (c.startsWith("#")) {
      const n = parseInt(c.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return NAMED[c] ?? m;
  });
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escapeAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Safe to embed inside <script type="application/ld+json">. */
export const escapeJsonLd = (json: string) =>
  json.replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

/** Strips <script>/<style> (with content) and all tags, decodes entities, collapses whitespace. */
export function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|td|th|blockquote|figcaption|section|article)>/gi, " ")
      // Inline tags join their text ("the <span>482</span>?" → "the 482?"); others separate words.
      .replace(/<\/?(span|strong|em|b|i|u|s|a|code|sup|sub|mark|small|abbr|time)\b[^>]*>/gi, "")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function words(text: string): string[] {
  const t = text.trim();
  return t ? t.split(/\s+/) : [];
}

export const countWords = (text: string) => words(text).length;

/** 225 words per minute, at least 1 minute when there is any text. */
export const readingTime = (wordCount: number) => (wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 225)) : 0);

/** Lowercase, non-alphanumerics → "-" (the scoring "slugify"). */
export const slugifyLoose = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Heading anchor id. */
export const slugifyHeading = (s: string) => slugifyLoose(stripTags(s)).slice(0, 80) || "section";

export function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, Math.max(0, max - 1)).trimEnd() + "…";
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** All <a> tags: href, rel, text. */
export function extractLinks(html: string): { href: string; rel: string; text: string; target: string }[] {
  const out: { href: string; rel: string; text: string; target: string }[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const get = (name: string) => {
      const r = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
      return r ? decodeEntities(r[2] ?? r[3] ?? r[4] ?? "") : "";
    };
    out.push({ href: get("href"), rel: get("rel").toLowerCase(), target: get("target"), text: stripTags(m[2]) });
  }
  return out;
}

/** All <img> tags: src, alt, width. */
export function extractImages(html: string): { src: string; alt: string; width: number | null }[] {
  const out: { src: string; alt: string; width: number | null }[] = [];
  const re = /<img\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const get = (name: string) => {
      const r = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
      return r ? decodeEntities(r[2] ?? r[3] ?? r[4] ?? "") : null;
    };
    const w = get("width");
    out.push({ src: get("src") ?? "", alt: get("alt") ?? "", width: w && /^\d+$/.test(w) ? Number(w) : null });
  }
  return out;
}

/** H1–H6 headings in document order. */
export function extractHeadings(html: string): { level: number; text: string; id: string | null }[] {
  const out: { level: number; text: string; id: string | null }[] = [];
  const re = /<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const id = /\bid\s*=\s*"([^"]*)"/i.exec(m[2])?.[1] ?? null;
    out.push({ level: Number(m[1]), text: stripTags(m[3]), id });
  }
  return out;
}

/** Plain text of each <p>. */
export function extractParagraphs(html: string): string[] {
  const out: string[] = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push(stripTags(m[1]));
  return out;
}
