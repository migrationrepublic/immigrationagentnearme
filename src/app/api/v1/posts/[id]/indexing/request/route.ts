import { handler, readJson } from "@/modules/cms/services/api";
import { requestIndexing } from "@/modules/cms/services/indexing";
type P = { id: string };

export const POST = handler<P>("indexing.submit", async ({ req, user, params, meta }) => {
  const body = await readJson<{ manualRequested?: unknown }>(req);
  return requestIndexing(params.id, user, { manualRequested: body.manualRequested === true }, meta);
});
