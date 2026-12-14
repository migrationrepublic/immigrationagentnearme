import { handler } from "@/modules/cms/services/api";
import { notFoundReport } from "@/modules/cms/services/links";

export const GET = handler("seo.reports", async ({ req }) => ({ items: await notFoundReport(Number(new URL(req.url).searchParams.get("days")) || 90) }));
