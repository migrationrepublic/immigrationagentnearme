import { handler, readJson } from "@/modules/cms/services/api";
import { SITE_URL } from "@/config/site";
import { getIndexingSettings, setIndexNowEnabled } from "@/modules/cms/services/indexing";

export const GET = handler("seo.reports", async () => {
  const s = await getIndexingSettings();
  return { enabled: s.indexnowEnabled, keyUrl: `${SITE_URL}/${s.indexnowKey}.txt` };
});
export const PUT = handler("gsc.connect", async ({ req, user, meta }) => {
  const b = await readJson<{ enabled?: unknown }>(req);
  const s = await setIndexNowEnabled(b.enabled === true, user, meta);
  return { enabled: s.indexnowEnabled, keyUrl: s.keyUrl, message: "IndexNow setting saved." };
});
