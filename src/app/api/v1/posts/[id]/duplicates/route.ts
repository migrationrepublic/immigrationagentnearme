import { handler } from "@/modules/cms/services/api";
import { duplicatePosts } from "@/modules/cms/services/links";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => ({ similar: await duplicatePosts(params.id) }));
