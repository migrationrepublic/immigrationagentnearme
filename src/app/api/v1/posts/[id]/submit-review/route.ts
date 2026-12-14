import { handler } from "@/modules/cms/services/api";
import { submitForReview } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.create", async ({ user, params, meta }) => ({
  ...(await submitForReview(params.id, user, meta)),
  message: "Submitted for review.",
}));
