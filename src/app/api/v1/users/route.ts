import { handler, readJson } from "@/modules/cms/services/api";
import { listUsers, updateUser, type UserUpdateInput } from "@/modules/cms/services/users";

/** GET /api/v1/users → { users, roles } (users.manage) */
export const GET = handler("users.manage", async () => listUsers());

/** PATCH /api/v1/users { id, role?, status? } (users.manage) */
export const PATCH = handler("users.manage", async ({ req, user, meta }) => {
  const body = await readJson<UserUpdateInput>(req);
  return { user: await updateUser(body, user, meta) };
});
