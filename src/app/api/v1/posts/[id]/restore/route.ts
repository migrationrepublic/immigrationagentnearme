import { handler } from "@/modules/cms/services/api";
import { restorePost } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.delete", async ({ user, params, meta }) => ({
  ...(await restorePost(params.id, user, meta)),
  message: "Post restored.",
}));
