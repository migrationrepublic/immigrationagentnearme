import { handler } from "@/modules/cms/services/api";
import { buildSitemapSet } from "@/modules/cms/services/sitemaps";

export const GET = handler("seo.reports", async () => {
  const set = await buildSitemapSet();
  return { ...set, files: set.files.map((f) => ({ name: f.name, urls: f.urls.length })) };
});
