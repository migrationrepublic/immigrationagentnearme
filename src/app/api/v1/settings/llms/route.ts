import { handler, readJson } from "@/modules/cms/services/api";
import { getLlmsSettings, saveLlmsSettings } from "@/modules/cms/services/robots-store";

export const GET = handler("seo.reports", async () => ({ settings: await getLlmsSettings() }));
export const PUT = handler("robots.edit", async ({ req, user, meta }) => ({
  settings: await saveLlmsSettings(await readJson(req), user, meta),
  message: "AI & llms.txt settings saved.",
}));
