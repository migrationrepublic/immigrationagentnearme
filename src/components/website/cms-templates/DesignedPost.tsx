import { Montserrat, Open_Sans, Poppins } from "next/font/google";
import { renderBlocksToHtml, type Design } from "@/modules/cms/core/blocks";
import { pageStyle, renderExact, renderHero } from "@/modules/cms/core/templates";
import { optimizeTemplateHtml, type ImageInfo } from "@/modules/cms/core/template-optimize";
import { escapeAttr, escapeHtml } from "@/modules/cms/core/text";
import type { Block } from "@/modules/cms/core/types";
// WordPress's site-wide CSS layer for imported pages (.tpl-exact); each page's own CSS overrides it.
import "./wp-theme.css";
import "./pv.css";
import "./pv-extra.css";
import "./story.css";
import "./story-extra.css";

/**
 * Renders a CMS post in its content type's fixed design (no template picker):
 *   pv    → Visa Subclass, Skill Occupation, Appeal & Review
 *   story → Visa Solution, Success Story
 *
 * Performance (target: LCP < 1 s on a cached page):
 *  - zero client JavaScript (server component, static HTML);
 *  - no icon font or third-party CSS (icons are inline SVG);
 *  - fonts: Inter is the site's variable font (already loaded by the root
 *    layout); the story design adds only the weights it uses, and only
 *    Poppins (its H1) is preloaded;
 *  - the hero image is fetched first; every other image is lazy, sized
 *    (no layout shift) and responsive (stored WebP variants).
 * All HTML comes from core renderers that sanitize it.
 */

const poppins = Poppins({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--tpl-font-poppins", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["700", "800", "900"], variable: "--tpl-font-montserrat", display: "swap", preload: false });
const openSans = Open_Sans({ subsets: ["latin"], weight: ["400"], variable: "--tpl-font-opensans", display: "swap", preload: false });

const SIZES: Record<Design, string> = {
  pv: "(max-width: 1100px) calc(100vw - 24px), 1056px",
  story: "(max-width: 900px) calc(100vw - 48px), 832px",
};

export interface DesignedPostProps {
  design: Design;
  blocks: Block[];
  /** The page's H1 when there is no hero block (custom H1, else the title). */
  h1: string;
  contact: { phone: string; email: string; siteUrl: string; sameAs: string[] };
  /** Size, alt text and responsive copies of the page's images, keyed by URL. */
  images?: Readonly<Record<string, ImageInfo>>;
  /** Visible freshness/authorship line (shown when the post enables "Show the Updated date"). */
  byline?: { updatedAt: string | null; authors: string[] } | null;
}

const SOCIAL: { match: RegExp; name: string; cls: string; path: string; color: string }[] = [
  {
    match: /facebook\.com/i,
    name: "Facebook",
    cls: "facebook",
    color: "#1877F2",
    path: "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z",
  },
  {
    match: /linkedin\.com/i,
    name: "LinkedIn",
    cls: "linkedin",
    color: "#0A66C2",
    path: "M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 10.9v8.37H9.25V10.9H6.46M7.86 6.78a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z",
  },
  {
    match: /instagram\.com/i,
    name: "Instagram",
    cls: "instagram",
    color: "#C13584",
    path: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4zM17.25 7.95a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0zM7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5z",
  },
  {
    match: /tiktok\.com/i,
    name: "TikTok",
    cls: "tiktok",
    color: "#000000",
    path: "M16.6 5.82s.51.5 0 0A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z",
  },
];

function ContactBar({ contact }: { contact: DesignedPostProps["contact"] }) {
  const host = contact.siteUrl.replace(/^https?:\/\//, "");
  const socials = SOCIAL.map((s) => ({ ...s, url: contact.sameAs.find((u) => s.match.test(u)) })).filter((s) => s.url);
  return (
    <aside className="contact-bar" aria-label="Contact Migration Republic">
      <div className="wrap">
        <div className="contact-row-primary">
          {contact.phone && <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>📞 {contact.phone}</a>}
          {contact.phone && contact.email && (
            <span className="dot-sep" aria-hidden="true">
              •
            </span>
          )}
          {contact.email && <a href={`mailto:${contact.email}`}>✉️ {contact.email}</a>}
          <span className="dot-sep" aria-hidden="true">
            •
          </span>
          <a href={contact.siteUrl}>🌐 {host}</a>
        </div>
        {socials.length > 0 && (
          <div className="contact-row-social">
            {socials.map((s) => (
              <a key={s.cls} href={s.url} target="_blank" rel="noopener" className={`social-link ${s.cls}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill={s.color} aria-hidden="true" focusable="false">
                  <path d={s.path} />
                </svg>
                <span>{s.name}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Sydney" });

/** Visible "Updated … · By …" line as HTML, so it sits among the design's sibling sections. */
function bylineHtml(byline: DesignedPostProps["byline"], design: Design): string {
  if (!byline || (!byline.updatedAt && !byline.authors.length)) return "";
  const parts: string[] = [];
  if (byline.updatedAt) parts.push(`Updated <time datetime="${escapeAttr(byline.updatedAt)}">${escapeHtml(fmtDate(byline.updatedAt))}</time>`);
  if (byline.authors.length) parts.push(`By ${escapeHtml(byline.authors.join(", "))}`);
  return `<p class="tpl-meta tpl-meta-${design}">${parts.join(" · ")}</p>`;
}

export function DesignedPost({ design, blocks, h1, contact, images, byline }: DesignedPostProps) {
  const sizes = SIZES[design];
  const fonts = `${poppins.variable} ${montserrat.variable} ${openSans.variable}`;

  // Imported WordPress page: its own scoped CSS, its own markup, nothing added or restyled.
  const css = pageStyle(blocks);
  if (css !== null) {
    const html = bylineHtml(byline, design) + optimizeTemplateHtml(renderExact(blocks), { images, priorityFirst: true, sizes });
    return (
      <article className={`tpl-exact ${fonts}`}>
        <style dangerouslySetInnerHTML={{ __html: css }} />
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </article>
    );
  }

  const hero = optimizeTemplateHtml(renderHero(blocks, design, h1), { images, priorityFirst: true, sizes });
  const body = optimizeTemplateHtml(renderBlocksToHtml(blocks, { design }).html, { images, sizes });

  // Hero, byline and sections are emitted as ONE sibling stream, exactly like the
  // design HTML (its CSS relies on sibling selectors such as :last-of-type).
  const meta = bylineHtml(byline, design);
  if (design === "pv") {
    return (
      <article className="tpl-pv">
        <div className="pv-wrap" dangerouslySetInnerHTML={{ __html: hero + meta + body }} />
      </article>
    );
  }
  return (
    <article className={`tpl-story ${fonts}`}>
      <header dangerouslySetInnerHTML={{ __html: hero }} />
      <div id="main-content">
        <div className="wrap" dangerouslySetInnerHTML={{ __html: meta + body }} />
      </div>
      <ContactBar contact={contact} />
    </article>
  );
}
