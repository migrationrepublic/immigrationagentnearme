import { handler, json } from "@/modules/cms/services/api";
import { duplicatePost } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.create", async ({ user, params, meta }) => json(await duplicatePost(params.id, user, meta), 201));
