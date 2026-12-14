import { handler } from "@/modules/cms/services/api";
import { inspectPost } from "@/modules/cms/services/gsc";
import { loadPost } from "@/modules/cms/services/post-data";
import { postCanonical } from "@/modules/cms/services/seo-head";
type P = { id: string };

export const POST = handler<P>("indexing.submit", async ({ params }) => {
  const row = await loadPost(params.id);
  return { inspection: await inspectPost(params.id, postCanonical(row)) };
});
