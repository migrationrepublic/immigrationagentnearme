import { handler } from "@/modules/cms/services/api";
import { linksReport } from "@/modules/cms/services/links";

export const GET = handler("seo.reports", async () => linksReport());
