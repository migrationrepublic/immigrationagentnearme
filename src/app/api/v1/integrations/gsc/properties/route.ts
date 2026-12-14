import { handler, readJson } from "@/modules/cms/services/api";
import { listProperties, selectProperty } from "@/modules/cms/services/gsc";

export const GET = handler("gsc.connect", async () => ({ properties: await listProperties() }));
export const PUT = handler("gsc.connect", async ({ req, user, meta }) => {
  const b = await readJson<{ siteUrl?: string }>(req);
  await selectProperty(b.siteUrl ?? "", user, meta);
  return { message: "Property saved." };
});
