import { handler, readJson } from "@/modules/cms/services/api";
import { schedulePost } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.publish", async ({ req, user, params, meta }) => {
  const body = await readJson<{ publish_at?: unknown }>(req);
  return { ...(await schedulePost(params.id, body.publish_at, user, meta)), message: "Post scheduled." };
});
