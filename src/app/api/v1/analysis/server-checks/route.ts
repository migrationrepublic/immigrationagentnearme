import { handler, readJson } from "@/modules/cms/services/api";
import { db } from "@/modules/cms/services/db";
import { keywordUsage } from "@/modules/cms/services/post-data";
import { textHash } from "@/modules/cms/services/crypto";

/** Keyword reuse + duplicate title/description counts for the live editor analysis. */
export const POST = handler("post.read", async ({ req }) => {
  const body = await readJson<{ focusKeyword?: string; seoTitle?: string; metaDescription?: string; exclude?: string }>(req);
  const dup = async (col: string, text?: string) => {
    if (!text?.trim()) return 0;
    let q = db().from("seo_post_seo").select("post_id, seo_posts!inner(status)", { count: "exact", head: true }).eq(col, textHash(text)).eq("seo_posts.status", "published");
    if (body.exclude) q = q.neq("post_id", body.exclude);
    return (await q).count ?? 0;
  };
  return {
    keywordUsedBefore: await keywordUsage(body.focusKeyword ?? "", body.exclude ?? null),
    duplicateTitles: await dup("seo_title_hash", body.seoTitle),
    duplicateDescriptions: await dup("meta_description_hash", body.metaDescription),
  };
});
