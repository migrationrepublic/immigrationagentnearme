import { handler } from "@/modules/cms/services/api";
import { db } from "@/modules/cms/services/db";

/** Content types (Migration Republic adaptation: posts, pages, occupations, …). */
export const GET = handler("post.read", async () => {
  const { data } = await db().from("seo_post_types").select("id, singular, plural, menu_order, sitemap_group").order("menu_order");
  return { postTypes: data ?? [] };
});
