import { handler } from "@/modules/cms/services/api";
import { indexingHistory } from "@/modules/cms/services/indexing";

export const GET = handler("seo.reports", async () => ({ items: await indexingHistory(200) }));
