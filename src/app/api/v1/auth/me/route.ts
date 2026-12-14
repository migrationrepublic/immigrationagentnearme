import { handler } from "@/modules/cms/services/api";

/** GET /api/v1/auth/me — the signed-in SEO user and their permissions (spec §17). */
export const GET = handler("session", async ({ user }) => ({
  user: { id: user.id, email: user.email, name: user.name, roles: user.roles },
  permissions: user.permissions,
}));
