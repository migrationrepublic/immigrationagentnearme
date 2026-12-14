import { handler, readJson } from "@/modules/cms/services/api";
import { getActiveRobots, listRobotsVersions, reviewRobots, rollbackRobots, saveRobots } from "@/modules/cms/services/robots-store";

export const GET = handler("seo.reports", async () => ({ content: await getActiveRobots(), versions: await listRobotsVersions() }));
/** Review: validation + diff + the final text (required rules added). */
export const POST = handler("seo.reports", async ({ req }) => {
  const body = await readJson<{ content?: string }>(req);
  return reviewRobots(body.content ?? "");
});
export const PUT = handler("robots.edit", async ({ req, user, meta }) => {
  const b = await readJson<{ content?: string; note?: string; confirm?: string }>(req);
  return { ...(await saveRobots(b.content ?? "", b.note ?? "", b.confirm ?? "", user, meta)), message: "robots.txt saved and published." };
});
export const PATCH = handler("robots.edit", async ({ req, user, meta }) => {
  const b = await readJson<{ versionId?: string; confirm?: string }>(req);
  return { ...(await rollbackRobots(b.versionId ?? "", b.confirm ?? "", user, meta)), message: "Version restored." };
});
