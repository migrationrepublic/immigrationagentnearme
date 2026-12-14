import { RESERVED_SLUGS } from "@/config/site";

/** Slug format stored in seo_posts.slug (matches the database check constraint). */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Spec §9: lowercase, non-word characters stripped, spaces → "-", "--"
 * collapsed, at most `max` characters (cut on a hyphen where possible).
 * Accents are folded so "Café visa" becomes "cafe-visa".
 */
export function slugify(input: string, max = 150): string {
  let s = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s-]+/g, " ")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  if (s.length > max) {
    const cut = s.slice(0, max);
    const lastHyphen = cut.lastIndexOf("-");
    s = (lastHyphen > max * 0.6 ? cut.slice(0, lastHyphen) : cut).replace(/-+$/g, "");
  }
  return s;
}

/** Applies the reserved-slug rule: a reserved slug gets "-post" appended. */
export function avoidReserved(slug: string): string {
  return RESERVED_SLUGS.has(slug) ? `${slug}-post` : slug;
}

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

/**
 * Returns `base`, or `base-2`, `base-3`, … — the first candidate for which
 * `isTaken` is false. Used for posts (against live posts AND tombstones) and
 * for taxonomy terms.
 */
export async function uniqueSlug(base: string, isTaken: (candidate: string) => Promise<boolean>): Promise<string> {
  const root = base || "untitled";
  if (!(await isTaken(root))) return root;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${root}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error(`Could not find a free slug for "${root}"`);
}
