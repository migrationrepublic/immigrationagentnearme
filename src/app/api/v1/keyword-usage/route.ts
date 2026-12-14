import { handler } from "@/modules/cms/services/api";
import { keywordUsage } from "@/modules/cms/services/post-data";

export const GET = handler("post.read", async ({ req }) => {
  const sp = new URL(req.url).searchParams;
  return { count: await keywordUsage(sp.get("keyword") ?? "", sp.get("exclude")) };
});
