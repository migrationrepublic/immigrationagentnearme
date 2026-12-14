import { handler } from "@/modules/cms/services/api";
import { listRevisions } from "@/modules/cms/services/posts";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => ({ revisions: await listRevisions(params.id) }));
