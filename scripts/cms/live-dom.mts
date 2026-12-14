/**
 * Extracts the Elementor page content from a LIVE WordPress page as a DOM
 * fragment. Fragment parsing matters: many HTML widgets contain a complete
 * <html><head><body> document of their own, and a full-document parse moves
 * that content out of place (the H1 ends up outside the widget).
 */
import { Window } from "happy-dom";

export interface LiveContent {
  root: Element | null;
  doc: Document;
  close: () => Promise<void>;
}

export function liveContent(html: string): LiveContent {
  const win = new Window({ settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true, disableIframePageLoading: true } });
  const start = html.indexOf('data-elementor-type="wp-page"');
  const doc = win.document as unknown as Document;
  if (start < 0) return { root: null, doc, close: () => win.happyDOM.close() };
  const open = html.lastIndexOf("<", start);
  const footer = html.indexOf("<footer", start);
  const div = win.document.createElement("div");
  div.innerHTML = html.slice(open, footer > 0 ? footer : undefined);
  const root = div.querySelector('[data-elementor-type="wp-page"]') ?? div;
  return { root: root as unknown as Element, doc, close: () => win.happyDOM.close() };
}

/** The HTML widgets' own containers, outermost first, in page order. */
export function htmlWidgetContainers(root: Element): Element[] {
  return [...root.querySelectorAll(".elementor-widget-html")]
    .filter((w) => !w.parentElement?.closest(".elementor-widget-html"))
    .map((w) => w.querySelector(":scope > .elementor-widget-container") ?? w);
}

/**
 * Undo WP Rocket lazy-loading: the live HTML has a placeholder `src` and the
 * real image in `data-lazy-src` / `data-lazy-srcset` (Google runs the script
 * and indexes the real image). Same for lazy background images.
 */
export function unLazy(root: Element): void {
  for (const img of root.querySelectorAll("img[data-lazy-src], img[data-lazy-srcset], source[data-lazy-srcset]")) {
    const src = img.getAttribute("data-lazy-src");
    const srcset = img.getAttribute("data-lazy-srcset");
    const sizes = img.getAttribute("data-lazy-sizes");
    if (src) img.setAttribute("src", src);
    if (srcset) img.setAttribute("srcset", srcset);
    if (sizes) img.setAttribute("sizes", sizes);
    for (const a of ["data-lazy-src", "data-lazy-srcset", "data-lazy-sizes", "data-ll-status"]) img.removeAttribute(a);
    img.classList.remove("rocket-lazyload", "lazyloaded", "entered");
  }
  for (const el of root.querySelectorAll("[data-bg]")) {
    const bg = el.getAttribute("data-bg");
    if (bg) el.setAttribute("style", `${el.getAttribute("style") ?? ""};background-image:url(${bg})`.replace(/^;/, ""));
    el.removeAttribute("data-bg");
  }
}
