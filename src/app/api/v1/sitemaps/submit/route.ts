import { handler } from "@/modules/cms/services/api";
import { sitemapStatus, submitSitemap } from "@/modules/cms/services/gsc";

export const GET = handler("seo.reports", async () => ({ status: await sitemapStatus() }));
export const POST = handler("indexing.submit", async () => submitSitemap(true));
