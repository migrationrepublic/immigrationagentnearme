import { handler } from "@/modules/cms/services/api";
import { postIndexing } from "@/modules/cms/services/indexing";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => postIndexing(params.id));
