import { handler, readJson } from "@/modules/cms/services/api";
import { acquireLock, releaseLock } from "@/modules/cms/services/posts";
type P = { id: string };

export const POST = handler<P>("post.edit", async ({ req, user, params, meta }) => {
  const body = await readJson<{ takeover?: unknown }>(req);
  return acquireLock(params.id, user, body.takeover === true, meta);
});
export const DELETE = handler<P>("post.edit", async ({ user, params }) => {
  await releaseLock(params.id, user);
  return { released: true };
});
