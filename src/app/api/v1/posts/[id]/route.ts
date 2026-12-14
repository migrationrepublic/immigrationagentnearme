import { handler, readJson } from "@/modules/cms/services/api";
import { deletePostPermanently, getPostForApi, updatePost } from "@/modules/cms/services/posts";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => getPostForApi(params.id));

export const PATCH = handler<P>("post.edit", async ({ req, user, params, meta }) => ({
  ...(await updatePost(params.id, await readJson(req), user, meta)),
  message: "Post saved successfully.",
}));

export const DELETE = handler<P>("post.delete_permanent", async ({ req, user, params, meta }) => {
  const body = await readJson<{ confirm?: unknown }>(req);
  return deletePostPermanently(params.id, body.confirm, user, meta);
});
