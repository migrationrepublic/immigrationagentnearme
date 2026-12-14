import "server-only";
import { redirect } from "next/navigation";
import type { ClientUser } from "../core/types";
import { getSeoAuth, type SeoUser } from "./auth";

/**
 * For SEO Admin server pages. The (panel) layout already gates access; this
 * re-reads the cached auth result (React cache → no extra round-trip) and
 * sends a signed-out visitor to the login page.
 */
export async function seoPageUser(next = "/seo-admin"): Promise<SeoUser> {
  const auth = await getSeoAuth();
  if (!auth.user) redirect(`/seo-admin/login?next=${encodeURIComponent(next)}`);
  return auth.user;
}

/** Plain-object view of the user for client components. */
export function clientUser(user: SeoUser): ClientUser {
  return { id: user.id, name: user.name, email: user.email, roles: [...user.roles], permissions: [...user.permissions] };
}
