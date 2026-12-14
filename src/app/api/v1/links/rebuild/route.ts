import { handler } from "@/modules/cms/services/api";
import { rebuildAllLinks } from "@/modules/cms/services/links";

export const POST = handler("sitemaps.manage", async ({ user }) => {
  const r = await rebuildAllLinks(user);
  return { ...r, message: `Link index rebuilt for ${r.posts} post(s).` };
});
