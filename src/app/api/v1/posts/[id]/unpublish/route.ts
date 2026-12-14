import { handler, readJson } from "@/modules/cms/services/api";
import { unpublishPost } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.publish", async ({ req, user, params, meta }) => {
  const body = await readJson<{ behavior?: unknown; redirect_target?: unknown }>(req);
  return { ...(await unpublishPost(params.id, body.behavior, body.redirect_target, user, meta)), message: "Post unpublished." };
});
