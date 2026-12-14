import { handler } from "@/modules/cms/services/api";
import { loadPost } from "@/modules/cms/services/post-data";
import { buildPostHead } from "@/modules/cms/services/seo-head";
type P = { id: string };

/** The head for the last SAVED version + its structured-data validation. */
export const GET = handler<P>("post.read", async ({ params }) => {
  const head = await buildPostHead(await loadPost(params.id));
  return { html: head.head.html, validation: head.validation, graph: head.graph };
});
