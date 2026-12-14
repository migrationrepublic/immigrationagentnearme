import { handler } from "@/modules/cms/services/api";
import { postLinks } from "@/modules/cms/services/links";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => postLinks(params.id));
