import { handler } from "@/modules/cms/services/api";
import { retryFailedIndexNow } from "@/modules/cms/services/indexing";

export const POST = handler("indexing.submit", async () => {
  const n = await retryFailedIndexNow(20);
  return { retried: n, message: n ? `Retried ${n} submission(s).` : "No failed submissions are due for a retry." };
});
