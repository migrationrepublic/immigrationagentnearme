import { handler } from "@/modules/cms/services/api";
import { dashboardData } from "@/modules/cms/services/dashboard";

export const GET = handler("seo.reports", async () => dashboardData());
