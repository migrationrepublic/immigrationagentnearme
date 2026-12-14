import { handler } from "@/modules/cms/services/api";
import { disconnect, gscStatus } from "@/modules/cms/services/gsc";

export const GET = handler("seo.reports", async () => ({ status: await gscStatus() }));
export const DELETE = handler("gsc.connect", async ({ user, meta }) => {
  await disconnect(user, meta);
  return { message: "Search Console disconnected." };
});
