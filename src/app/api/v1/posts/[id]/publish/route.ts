import { handler, readJson } from "@/modules/cms/services/api";
import { publishPost } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.publish", async ({ req, user, params, meta }) => {
  const body = await readJson<{ acknowledge_warnings?: unknown }>(req);
  const r = await publishPost(params.id, body.acknowledge_warnings === true, user, meta);
  return { ...r, message: r.acknowledged ? "Published with acknowledged warnings." : "Published successfully!" };
});
