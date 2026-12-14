import "server-only";
import { revalidatePath, revalidateTag } from "next/cache";
import { reindexPostLinks } from "./links";
import { refreshAnalysis } from "./scoring-store";
import { queueLiveVerification } from "./verify";

/**
 * Side effects after content changes (spec principle 6): each one is
 * best-effort and logged — a failure here never fails the main action.
 */

export const CONTENT_TAG = "seo-content";
export const SITEMAP_TAG = "seo-sitemaps";

async function safely(what: string, fn: () => unknown): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(`[cms/effects] ${what} failed:`, err);
  }
}

export function revalidateContent(path?: string | null): void {
  try {
    revalidateTag(CONTENT_TAG, "max");
    revalidateTag(SITEMAP_TAG, "max");
    if (path) revalidatePath(path);
  } catch (err) {
    // Outside a request (tests, scripts) there is nothing to revalidate.
    console.warn("[cms/effects] revalidate skipped:", (err as Error).message);
  }
}

export async function afterContentSave(postId: string, opts: { published: boolean; path?: string | null }): Promise<void> {
  await safely("link indexing", () => reindexPostLinks(postId));
  await safely("scoring", () => refreshAnalysis(postId));
  revalidateContent(opts.path);
  if (opts.published) await safely("live verification queue", () => queueLiveVerification(postId));
  if (opts.published) {
    await safely("Search Console sitemap", async () => {
      const { resubmitSitemapBestEffort } = await import("./gsc");
      await resubmitSitemapBestEffort();
    });
  }
}

export async function afterContentRemoved(postId: string, path?: string | null): Promise<void> {
  revalidateContent(path);
  await safely("Search Console sitemap", async () => {
    const { resubmitSitemapBestEffort } = await import("./gsc");
    await resubmitSitemapBestEffort();
  });
  void postId;
}
