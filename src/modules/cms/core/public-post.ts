import type { Metadata } from "next";
import type { Design } from "./blocks";
import type { ImageInfo } from "./template-optimize";
import type { Block } from "./types";

/** Shapes of a published post on the public site (built in services/public-posts.ts). Browser-safe. */

/** Everything needed to draw a post's body (public page and signed-in preview). */
export interface PostRenderData {
  postType: string;
  h1: string;
  design: Design | null;
  blocks: Block[];
  /** Classic body HTML (sanitized on save, auto TOC inserted) for types without a fixed design. */
  html: string;
  images: Record<string, ImageInfo>;
  byline: { updatedAt: string | null; authors: string[] } | null;
  contact: { phone: string; email: string; siteUrl: string; sameAs: string[] };
  featured: { url: string; alt: string; width: number | null; height: number | null } | null;
  publishedAt: string | null;
  modifiedAt: string | null;
}

export interface PublicPost extends PostRenderData {
  path: string;
  metadata: Metadata;
  /** The page's JSON-LD graph, already escaped for a <script> element. */
  jsonLd: string;
}

export interface BlogListItem {
  title: string;
  path: string;
  excerpt: string;
  publishedAt: string | null;
  featured: { url: string; alt: string; width: number | null; height: number | null } | null;
}

/** A blog post card on the homepage "Latest Migration News" (with its category names). */
export interface NewsItem extends BlogListItem {
  categories: string[];
}
