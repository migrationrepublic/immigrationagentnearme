import type { Metadata } from "next";
import { escapeAttr, escapeHtml, escapeJsonLd } from "./text";

/** Head tags (spec §11.1): one title, one canonical, ONE robots tag, OG, Twitter, one JSON-LD graph. */

export interface RobotsAdvanced {
  nosnippet?: boolean;
  max_snippet?: number;
  max_image_preview?: "none" | "standard" | "large";
  max_video_preview?: number;
  noimageindex?: boolean;
  notranslate?: boolean;
  noarchive?: boolean;
}

export function robotsContent(index: boolean, follow: boolean, adv: RobotsAdvanced = {}): string {
  const parts = [index ? "index" : "noindex", follow ? "follow" : "nofollow"];
  parts.push(`max-video-preview:${adv.max_video_preview ?? -1}`);
  parts.push(`max-image-preview:${adv.max_image_preview ?? "large"}`);
  parts.push(adv.nosnippet ? "nosnippet" : `max-snippet:${adv.max_snippet ?? -1}`);
  if (adv.noimageindex) parts.push("noimageindex");
  if (adv.notranslate) parts.push("notranslate");
  if (adv.noarchive) parts.push("noarchive");
  return parts.join(", ");
}

export interface HeadInput {
  title: string;
  description: string; // empty → no tag
  canonical: string;
  robots: string;
  siteName: string;
  ogType: "article" | "website";
  ogTitle: string;
  ogDescription: string;
  image: { url: string; alt: string } | null;
  publishedTime: string | null;
  modifiedTime: string | null;
  section: string | null;
  authors: string[];
  twitterCard: "summary" | "summary_large_image";
  twitterSite: string;
  twitterTitle: string;
  twitterDescription: string;
  jsonLd: unknown;
}

export interface RenderedHead {
  metadata: Metadata;
  html: string;
}

export function renderSeoHead(h: HeadInput): RenderedHead {
  const metadata: Metadata = {
    title: { absolute: h.title },
    // null, not absent: an empty description must not inherit the site-wide default
    // (Next.js would also copy it into og:/twitter:description). WordPress prints none.
    description: h.description || null,
    alternates: { canonical: h.canonical },
    robots: h.robots,
    openGraph: {
      locale: "en_US",
      type: h.ogType,
      title: h.ogTitle,
      ...(h.ogDescription ? { description: h.ogDescription } : {}),
      url: h.canonical,
      siteName: h.siteName,
      ...(h.image ? { images: [{ url: h.image.url, width: 1200, height: 630, alt: h.image.alt }] } : {}),
      ...(h.ogType === "article"
        ? {
            ...(h.publishedTime ? { publishedTime: h.publishedTime } : {}),
            ...(h.modifiedTime ? { modifiedTime: h.modifiedTime } : {}),
            ...(h.section ? { section: h.section } : {}),
            ...(h.authors.length ? { authors: h.authors } : {}),
          }
        : {}),
    },
    twitter: {
      card: h.twitterCard,
      ...(h.twitterSite ? { site: h.twitterSite, creator: h.twitterSite } : {}),
      title: h.twitterTitle,
      ...(h.twitterDescription ? { description: h.twitterDescription } : {}),
      ...(h.image ? { images: [h.image.url] } : {}),
    },
  };

  const meta = (attr: "name" | "property", key: string, value: string | null | undefined) =>
    value ? `<meta ${attr}="${key}" content="${escapeAttr(value)}">` : "";
  const lines = [
    `<title>${escapeHtml(h.title)}</title>`,
    meta("name", "description", h.description),
    `<link rel="canonical" href="${escapeAttr(h.canonical)}">`,
    meta("name", "robots", h.robots),
    meta("property", "og:locale", "en_US"),
    meta("property", "og:type", h.ogType),
    meta("property", "og:title", h.ogTitle),
    meta("property", "og:description", h.ogDescription),
    meta("property", "og:url", h.canonical),
    meta("property", "og:site_name", h.siteName),
    ...(h.image
      ? [meta("property", "og:image", h.image.url), meta("property", "og:image:width", "1200"), meta("property", "og:image:height", "630"), meta("property", "og:image:alt", h.image.alt)]
      : []),
    meta("property", "article:published_time", h.publishedTime),
    meta("property", "article:modified_time", h.modifiedTime),
    meta("property", "article:section", h.section),
    meta("name", "twitter:card", h.twitterCard),
    meta("name", "twitter:site", h.twitterSite),
    meta("name", "twitter:creator", h.twitterSite),
    meta("name", "twitter:title", h.twitterTitle),
    meta("name", "twitter:description", h.twitterDescription),
    h.image ? meta("name", "twitter:image", h.image.url) : "",
    `<script type="application/ld+json">${escapeJsonLd(JSON.stringify(h.jsonLd))}</script>`,
  ];
  return { metadata, html: lines.filter(Boolean).join("\n") };
}
