import { decodeEntities } from "./text";

/**
 * Rank Math parity (browser-safe). Rank Math 1.0.283 is the site's SEO
 * plugin before the migration; Google has indexed what it prints, so the CMS
 * prints the same.
 *
 * Automatic meta description (no description saved): Rank Math's %excerpt%
 * (Singular::get_post_description → Post_Variables::get_post_content):
 * the first paragraph containing the primary focus keyword, else the first
 * paragraph, cut at a word boundary to 160 characters. Ported from the
 * plugin source and checked against all 426 live automatic descriptions.
 *
 * PHP/PCRE semantics are kept on purpose: \s is ASCII whitespace only (a
 * no-break space is NOT whitespace), trim() strips " \t\n\r\0\x0B", and
 * lengths count Unicode characters (mb_*).
 */

const WS = "[ \\t\\n\\r\\f\\v]";
const PHP_TRIM = " \t\n\r\0\x0b";
const ALLBLOCKS =
  "(?:table|thead|tfoot|caption|col|colgroup|tbody|tr|td|th|div|dl|dd|dt|ul|ol|li|pre|form|map|area|blockquote|address|style|p|h[1-6]|hr|fieldset|legend|section|article|aside|hgroup|header|footer|nav|figure|figcaption|details|menu|summary)";

const rx = (src: string, flags = "g") => new RegExp(src, flags);

export function phpTrim(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && PHP_TRIM.includes(s[a])) a++;
  while (b > a && PHP_TRIM.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

/** wp_replace_in_html_tags(): replaces only inside tags and comments. */
function replaceInHtmlTags(text: string, from: string, to: string): string {
  const parts = text.split(/(<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:]]>|$)|<[^>]*>?)/);
  return parts.map((p, i) => (i % 2 === 1 && p ? p.split(from).join(to) : p)).join("");
}

/** WordPress wpautop() (with $br = true). */
export function wpautop(input: string): string {
  if (phpTrim(input) === "") return "";
  let text = input + "\n";
  const pre: [string, string][] = [];
  if (text.includes("<pre")) {
    const chunks = text.split("</pre>");
    const last = chunks.pop() ?? "";
    text = "";
    chunks.forEach((c, i) => {
      const start = c.indexOf("<pre");
      if (start === -1) {
        text += c;
        return;
      }
      const name = `<pre wp-pre-tag-${i}></pre>`;
      pre.push([name, c.slice(start) + "</pre>"]);
      text += c.slice(0, start) + name;
    });
    text += last;
  }
  text = text.replace(rx(`<br${WS}*/?>${WS}*<br${WS}*/?>`), "\n\n");
  text = text.replace(rx(`(<${ALLBLOCKS}[ \\t\\n\\r\\f\\v/>])`), "\n\n$1");
  text = text.replace(rx(`(</${ALLBLOCKS}>)`), "$1\n\n");
  text = text.replace(rx(`(<hr${WS}*?/?>)`), "$1\n\n");
  text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  text = replaceInHtmlTags(text, "\n", " <!-- wpnl --> ");
  if (text.includes("<option")) {
    text = text.replace(rx(`${WS}*<option`), "<option").replace(rx(`</option>${WS}*`), "</option>");
  }
  if (text.includes("</object>")) {
    text = text
      .replace(rx(`(<object[^>]*>)${WS}*`), "$1")
      .replace(rx(`${WS}*</object>`), "</object>")
      .replace(rx(`${WS}*(</?(?:param|embed)[^>]*>)${WS}*`), "$1");
  }
  if (text.includes("<source") || text.includes("<track")) {
    text = text
      .replace(rx(`([<\\[](?:audio|video)[^>\\]]*[>\\]])${WS}*`), "$1")
      .replace(rx(`${WS}*([<\\[]/(?:audio|video)[>\\]])`), "$1")
      .replace(rx(`${WS}*(<(?:source|track)[^>]*>)${WS}*`), "$1");
  }
  if (text.includes("<figcaption")) {
    text = text.replace(rx(`${WS}*(<figcaption[^>]*>)`), "$1").replace(rx(`</figcaption>${WS}*`), "</figcaption>");
  }
  text = text.replace(/\n\n+/g, "\n\n");
  const paragraphs = text.split(rx(`\\n${WS}*\\n`)).filter((p) => p !== "");
  text = paragraphs.map((p) => "<p>" + p.replace(/^\n+|\n+$/g, "") + "</p>\n").join("");
  text = text.replace(rx(`<p>${WS}*</p>`), "");
  text = text.replace(/<p>([^<]+)<\/(div|address|form)>/g, "<p>$1</p></$2>");
  text = text.replace(rx(`<p>${WS}*(</?${ALLBLOCKS}[^>]*>)${WS}*</p>`), "$1");
  text = text.replace(/<p>(<li.+?)<\/p>/g, "$1");
  text = text.replace(/<p><blockquote([^>]*)>/gi, "<blockquote$1><p>");
  text = text.split("</blockquote></p>").join("</p></blockquote>");
  text = text.replace(rx(`<p>${WS}*(</?${ALLBLOCKS}[^>]*>)`), "$1");
  text = text.replace(rx(`(</?${ALLBLOCKS}[^>]*>)${WS}*</p>`), "$1");
  text = text.replace(/<(script|style|svg|math)[\s\S]*?<\/\1>/g, (m) => m.split("\n").join("<WPPreserveNewline />"));
  text = text.split("<br>").join("<br />").split("<br/>").join("<br />");
  text = text.replace(rx(`(?<!<br />)${WS}*\\n`), "<br />\n");
  text = text.split("<WPPreserveNewline />").join("\n");
  text = text.replace(rx(`(</?${ALLBLOCKS}[^>]*>)${WS}*<br />`), "$1");
  text = text.replace(rx(`<br />(${WS}*</?(?:p|li|div|dl|dd|dt|th|pre|td|ul|ol)[^>]*>)`), "$1");
  text = text.replace(/\n<\/p>$/, "</p>");
  for (const [name, html] of pre) text = text.split(name).join(html);
  if (text.includes("<!-- wpnl -->")) text = text.split(" <!-- wpnl --> ").join("\n").split("<!-- wpnl -->").join("\n");
  return text;
}

/** Helper::strip_shortcodes(). */
function stripShortcodes(c: string): string {
  if (!c.includes("[")) return c;
  c = c.replace(rx(`${WS}*\\[caption[^\\]]*\\][\\s\\S]*?\\[/caption\\]${WS}*`, "gi"), "");
  return c.replace(/\[\/?[\s\S]*?\]/g, "");
}

/** wp_kses($c, ['p' => []]): <p> without attributes, every other tag dropped (its text stays). */
function ksesParagraphsOnly(c: string): string {
  c = c.replace(/<!--[\s\S]*?(-->|$)/g, "");
  return c.replace(/<[^>]*(>|$)/g, (t) => {
    const m = rx(`^<${WS}*(/)?${WS}*([a-zA-Z0-9-]+)`, "").exec(t);
    if (m && m[2].toLowerCase() === "p") return m[1] ? "</p>" : "<p>";
    return "";
  });
}

/** wp_strip_all_tags(). */
export function stripAllTags(s: string, removeBreaks = false): string {
  s = s.replace(/<(script|style)[^>]*?>[\s\S]*?<\/\1>/gi, "").replace(/<[^>]*>/g, "");
  if (removeBreaks) s = s.replace(/[\r\n\t ]+/g, " ");
  return phpTrim(s);
}

/** Str::truncate( $str, $length ) with mb_* character counting. */
export function truncate(input: string, length = 160): string {
  const s = stripAllTags(input, true);
  const chars = Array.from(s);
  let excerpt = chars.slice(0, length).join("");
  excerpt = excerpt.replace(rx(`&[^;\\t\\n\\r\\f\\v ]{0,6}$`, ""), "");
  if (s !== excerpt) {
    const trimmed = Array.from(phpTrim(excerpt));
    const pos = trimmed.lastIndexOf(" ");
    excerpt = pos === -1 ? "" : chars.slice(0, pos).join("");
  }
  return excerpt;
}

const KW_ESCAPES: [string, string][] = [
  [",", "|"],
  [" ", "."],
  ["/", "\\/"],
  ["(", "\\("],
  [")", "\\)"],
  ["[", "\\["],
  ["]", "\\]"],
  ["{", "\\{"],
  ["}", "\\}"],
  ["?", "\\?"],
  ["*", "\\*"],
  ["+", "\\+"],
  ["^", "\\^"],
  ["$", "\\$"],
];

/** Post_Variables::get_post_content(): the text behind %excerpt% when there is no excerpt. */
function excerptFromContent(content: string, focusKeyword: string): string {
  if (!content) return "";
  let pc = content.replace(/<!--[\s\S]*?-->/g, "");
  pc = ksesParagraphsOnly(wpautop(stripShortcodes(pc)));
  pc = pc.replace(rx(`<p[^>]*>(${WS}|&nbsp;)*</p>`), "");
  const primary = phpTrim(focusKeyword.split(",")[0] ?? "");
  if (primary) {
    let kw = primary;
    for (const [a, b] of KW_ESCAPES) kw = kw.split(a).join(b);
    try {
      const m = new RegExp(`<p>(.*${kw}.*)</p>`, "iu").exec(pc);
      if (m) return m[1];
    } catch {
      /* a keyword that is not a valid pattern: Rank Math's preg_match fails too */
    }
  }
  const first = /<p>(.*)<\/p>/iu.exec(pc);
  return first ? first[1] : stripAllTags(content);
}

/** Paper::get_description() clean-up of the final value. */
export function paperDescription(value: string): string {
  return stripAllTags(phpTrim(value).replace(/\\/g, ""), true);
}

/**
 * The automatic description Rank Math prints for `contentHtml` (decoded once,
 * as a browser reads the attribute).
 */
export function rankMathAutoDescription(contentHtml: string, focusKeyword: string): string {
  let out = excerptFromContent(contentHtml ?? "", focusKeyword ?? "");
  out = out.replace(rx(`${WS}{2,}`), " "); // Replacer::replace()
  out = truncate(out, 160);
  return decodeEntities(paperDescription(out));
}

/** A saved Rank Math description as printed (Post::get_meta → replace_vars, then Paper). */
export function rankMathSavedDescription(raw: string): string {
  let v = stripAllTags(raw ?? "");
  if (v.includes("%")) v = v.replace(rx(`${WS}{2,}`), " ");
  return decodeEntities(paperDescription(v));
}

// ── Snapshot of the values Rank Math printed at migration time ───────────────

/**
 * Stored per imported post. The CMS keeps WordPress's exact automatic
 * description and Rank Math's saved score while the post is unchanged
 * (content + SEO fields), so nothing Google sees moves at the switch. After
 * an edit the CMS computes them itself, as Rank Math would on "Update".
 */
export interface RankMathSnapshot {
  /** rank_math_seo_score as saved in WordPress (0–100). */
  score: number | null;
  /** The automatic meta description WordPress printed (only when no description was saved). */
  autoDescription: string;
  /** Fingerprint of the post content the values belong to. */
  contentHash: string;
  /** The primary focus keyword the automatic description was chosen with. */
  primaryKeyword: string;
  /** Fingerprint of the SEO inputs the score belongs to. */
  seoHash: string;
}

/** cyrb53: small, fast, deterministic string fingerprint (not for security). */
export function fingerprint(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface SeoInputs {
  title: string;
  slug: string;
  focusKeyword: string;
  additionalKeywords: readonly string[];
  seoTitleRaw: string;
  metaDescriptionRaw: string;
}

export const contentFingerprint = (bodyHtml: string) => fingerprint(bodyHtml ?? "");
export const seoFingerprint = (p: SeoInputs) =>
  fingerprint(JSON.stringify([p.title, p.slug, p.focusKeyword, [...p.additionalKeywords], p.seoTitleRaw, p.metaDescriptionRaw]));

/** The automatic description: WordPress's while the content and primary keyword are unchanged, else Rank Math's rule. */
export function autoDescriptionFor(snapshot: RankMathSnapshot | null | undefined, bodyHtml: string, p: SeoInputs): string {
  if (snapshot && snapshot.contentHash === contentFingerprint(bodyHtml) && snapshot.primaryKeyword === p.focusKeyword) return snapshot.autoDescription;
  return rankMathAutoDescription(bodyHtml, p.focusKeyword);
}

/** Rank Math's saved score while the post is unchanged since the migration; null after an edit. */
export function rankMathScoreFor(snapshot: RankMathSnapshot | null | undefined, bodyHtml: string, p: SeoInputs): number | null {
  if (!snapshot || snapshot.score === null) return null;
  return snapshot.contentHash === contentFingerprint(bodyHtml) && snapshot.seoHash === seoFingerprint(p) ? snapshot.score : null;
}
