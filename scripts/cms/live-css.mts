/**
 * A WordPress page's own CSS, as it is BEFORE WP Rocket optimises it.
 *
 * The cached live page has "Remove Unused CSS" applied: the HTML widgets' own
 * <style> blocks and the Elementor stylesheets are folded into one page-wide
 * <style id="wpr-usedcss">, so the importer found no CSS to carry over. WP
 * Rocket's documented bypass (?nowprocket=1) serves the original markup.
 */
import { scopeCss, defaultCssUrlAllow } from "../../src/modules/cms/core/css-scope";
import { liveContent, htmlWidgetContainers } from "./live-dom.mjs";

export type PageMode = "html" | "elementor" | "empty" | "none";

const FONT_MAP: Record<string, string> = { Inter: "var(--tpl-font-inter), 'Inter'", Poppins: "var(--tpl-font-poppins), 'Poppins'", Montserrat: "var(--tpl-font-montserrat), 'Montserrat'", "Open Sans": "var(--tpl-font-opensans), 'Open Sans'" };
export const fontsSeen = new Map<string, number>();

export function mapFonts(css: string): string {
  return css.replace(/font-family\s*:\s*([^;}]+)/gi, (whole, list: string) => {
    for (const f of list.split(",")) {
      const name = f.trim().replace(/^['"]|['"]$/g, "");
      if (name && !/^(sans-serif|serif|monospace|inherit|initial|-apple-system|system-ui|BlinkMacSystemFont|Segoe UI|Roboto|Helvetica|Arial|var\(.*)$/i.test(name)) fontsSeen.set(name, (fontsSeen.get(name) ?? 0) + 1);
    }
    return `font-family: ${list.replace(/(['"])(Inter|Poppins|Montserrat|Open Sans)\1|\b(Inter|Poppins|Montserrat)\b/g, (m, _q, a, b) => FONT_MAP[a ?? b] ?? m)}`;
  });
}

/** The page as WordPress renders it without WP Rocket (original <style>s and stylesheet links). */
export async function fetchRawPage(link: string): Promise<{ status: number; html: string }> {
  const u = new URL(link);
  u.searchParams.set("nowprocket", "1");
  const res = await fetch(u, { redirect: "manual", headers: { "User-Agent": "MigrationRepublic-CMS-Importer/1.0" } });
  return { status: res.status, html: res.status === 200 ? await res.text() : "" };
}

/** Elementor's own CSS for a page (its post CSS, the global kit, frontend + widget styles), url()s made absolute. */
export async function elementorCss(html: string, origin: string): Promise<string> {
  const head = html.slice(0, html.indexOf("</head>") > 0 ? html.indexOf("</head>") : undefined);
  const hrefs = [...head.matchAll(/<link\b[^>]*rel=['"]stylesheet['"][^>]*>/gi)]
    .map((m) => /href=['"]([^'"]+)['"]/.exec(m[0])?.[1] ?? "")
    .filter((h) => /\/(elementor|elementor-pro)\//.test(h) || /\/uploads\/elementor\/css\//.test(h));
  const parts: string[] = [];
  for (const href of [...new Set(hrefs)]) {
    try {
      const url = new URL(href.replace(/&#038;|&amp;/g, "&"), origin).toString();
      const res = await fetch(url);
      if (!res.ok) continue;
      const css = await res.text();
      parts.push(css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, q, u) => (/^(data:|https?:|\/)/.test(u) ? whole : `url(${q}${new URL(u, url).toString()}${q})`)));
    } catch {
      /* a missing stylesheet only affects looks */
    }
  }
  for (const m of head.matchAll(/<style\b[^>]*id=['"][^'"]*elementor[^'"]*['"][^>]*>([\s\S]*?)<\/style>/gi)) parts.push(m[1]);
  return parts.join("\n");
}

/** How the importer treats a page, from its Elementor widgets. */
export function modeOf(contentHtml: string): PageMode {
  const widgets = [...new Set([...contentHtml.matchAll(/data-widget_type="([^"]+)"/g)].map((m) => m[1].replace(/\.default$/, "")))];
  if (!widgets.length) return "empty";
  return widgets.every((w) => w === "html") ? "html" : "elementor";
}

/** Top-level CSS blocks ({prelude, body}), one level deep: enough for Elementor's post CSS. */
function cssBlocks(css: string): { prelude: string; body: string }[] {
  const out: { prelude: string; body: string }[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    let depth = 1;
    let k = open + 1;
    while (k < css.length && depth) {
      if (css[k] === "{") depth++;
      else if (css[k] === "}") depth--;
      k++;
    }
    out.push({ prelude: css.slice(i, open).trim(), body: css.slice(open + 1, k - 1) });
    i = k;
  }
  return out;
}

/**
 * HTML-widget pages keep the widget content only; the Elementor container around it
 * (one per page) carries the page's vertical spacing in its post CSS
 * (--margin-top / --padding-top …, per breakpoint) and its box (side padding, boxed width).
 * Both go onto the content wrapper (.tpl-exact > div). Already scoped: append AFTER scopePageCss.
 */
async function containerSpacingCss(rawHtml: string, root: Element, pageId: string | null, origin: string): Promise<string> {
  const tops = [...root.children].filter((c) => c.querySelector(".elementor-widget-html"));
  const cls = tops.length === 1 ? (tops[0].getAttribute("class") ?? "") : "";
  const elId = /\belementor-element-([0-9a-f]+)\b/.exec(cls)?.[1];
  if (!elId || !pageId) return "";
  // Elementor container box: 10px default side padding; a "boxed" container centres its content at the
  // kit's content width (--mr-container-max-width, set per breakpoint in wp-theme.css).
  const box = [
    "box-sizing:border-box",
    "padding-left:var(--padding-left,10px)",
    "padding-right:var(--padding-right,10px)",
    ...(/\be-con-boxed\b/.test(cls) ? ["max-width:calc(var(--mr-container-max-width,1140px) + var(--padding-left,10px) + var(--padding-right,10px))", "margin-left:auto", "margin-right:auto"] : []),
  ];
  const base = `.tpl-exact > div{margin-top:var(--margin-top,0px);margin-bottom:var(--margin-bottom,0px);padding-top:var(--padding-top,0px);padding-bottom:var(--padding-bottom,0px);${box.join(";")}}`;
  const head = rawHtml.slice(0, rawHtml.indexOf("</head>") > 0 ? rawHtml.indexOf("</head>") : undefined);
  const link = new RegExp(`<link\\b[^>]*id=['"]elementor-post-${pageId}-css['"][^>]*>`).exec(head)?.[0];
  const href = link && /href=['"]([^'"]+)['"]/.exec(link)?.[1];
  const res = href ? await fetch(new URL(href.replace(/&#038;|&amp;/g, "&"), origin)) : null;
  const postCss = res?.ok ? await res.text() : "";
  const sel = new RegExp(`^\\.elementor-${pageId} \\.elementor-element\\.elementor-element-${elId}$`);
  const pick = (body: string) => [...body.matchAll(/--(margin|padding)-(top|bottom|left|right)\s*:\s*([^;}]+)/g)].map((m) => `--${m[1]}-${m[2]}:${m[3].trim()}`).join(";");
  const rules: string[] = [];
  for (const b of cssBlocks(postCss)) {
    if (sel.test(b.prelude)) {
      const d = pick(b.body);
      if (d) rules.push(`.tpl-exact > div{${d}}`);
    } else if (/^@media\b/.test(b.prelude)) {
      const inner = cssBlocks(b.body).filter((x) => sel.test(x.prelude)).map((x) => pick(x.body)).filter(Boolean);
      if (inner.length) rules.push(`${b.prelude}{.tpl-exact > div{${inner.join(";")}}}`);
    }
  }
  return [base, ...rules].join("\n").replace(/</g, "");
}

/**
 * Raw (unscoped) CSS of a page: the <style>s inside its content (+ Elementor's CSS for
 * Elementor pages), the id of the Elementor page wrapper (<div class="elementor elementor-{id}">)
 * and, for HTML-widget pages, the container spacing (already scoped).
 */
export async function rawPageCss(rawHtml: string, mode: PageMode, origin: string): Promise<{ css: string; pageId: string | null; spacing: string }> {
  if (mode === "empty" || mode === "none") return { css: "", pageId: null, spacing: "" };
  const live = liveContent(rawHtml);
  try {
    const scope = live.root ? (mode === "elementor" ? [live.root] : htmlWidgetContainers(live.root)) : [];
    const own = scope.flatMap((c) => [...c.querySelectorAll("style")].map((s) => s.textContent ?? "")).join("\n");
    const pageId = live.root?.getAttribute("data-elementor-id") ?? null;
    const spacing = mode === "html" && live.root ? await containerSpacingCss(rawHtml, live.root, pageId, origin) : "";
    return { css: own + (mode === "elementor" ? "\n" + (await elementorCss(rawHtml, origin)) : ""), pageId, spacing };
  } finally {
    await live.close();
  }
}

/**
 * Page CSS as stored in the page_style block: fonts mapped, scoped to .tpl-exact.
 * The page keeps the Elementor wrapper's CONTENT only, so .tpl-exact stands in for the
 * wrapper itself (.elementor / .elementor-{pageId}) and for the body's .elementor-kit-{n}.
 */
export function scopePageCss(css: string, origin: string, pageId?: string | null): string {
  const wrapper = new RegExp(`\\.tpl-exact (?:\\.elementor(?:-${pageId && /^\d+$/.test(pageId) ? pageId : "kit-\\d+"})?|\\.elementor-kit-\\d+)+(?![\\w-])`, "g");
  return scopeCss(mapFonts(css), ".tpl-exact", defaultCssUrlAllow([origin]))
    .replace(/\.tpl-exact \.elementor-kit-\d+(?![\w-])/g, ".tpl-exact")
    .replace(wrapper, ".tpl-exact");
}
