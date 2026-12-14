import { handler } from "@/modules/cms/services/api";
import { getLiveVerification, verifyLive } from "@/modules/cms/services/verify";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => ({ verification: await getLiveVerification(params.id) }));
export const POST = handler<P>("post.read", async ({ params }) => verifyLive(params.id));
