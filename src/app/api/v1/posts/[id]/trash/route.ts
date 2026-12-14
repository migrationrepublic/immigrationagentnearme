import { handler, readJson } from "@/modules/cms/services/api";
import { trashPost } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.delete", async ({ req, user, params, meta }) => {
  const body = await readJson<{ behavior?: unknown; redirect_target?: unknown }>(req);
  return { ...(await trashPost(params.id, body.behavior, body.redirect_target, user, meta)), message: "Post moved to the Trash." };
});
