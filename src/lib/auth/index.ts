import "server-only";
import { createClientForAction } from "@/lib/supabase/server";
import { supabaseServer } from "@/lib/supabase/admin";
import { UserFacingError } from "@/lib/errors";

/**
 * Server-side admin verification. Server-only: it imports `next/headers`
 * via supabase-server, so it can never be bundled into client code.
 *
 * Uses `auth.getClaims()`, which cryptographically verifies the session JWT
 * (locally against the project's published signing keys, or via the Auth
 * server for legacy symmetric keys). Never use `getSession()` for
 * authorization: it returns whatever is in the cookie without verifying it.
 *
 * @returns the verified admin's user id, or null if the caller is not a
 *          signed-in admin (or anything goes wrong — fail closed).
 */
export async function getVerifiedAdminId(): Promise<string | null> {
  try {
    const supabase = await createClientForAction();
    const { data, error } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (error || !userId) return null;

    const { data: admin, error: adminError } = await supabaseServer
      .from("admins")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    if (adminError) {
      console.error("[auth] admins lookup failed:", adminError);
      return null;
    }

    return admin ? userId : null;
  } catch (err) {
    console.error("[auth] admin verification failed:", err);
    return null;
  }
}

/**
 * Throws a user-facing error unless the caller is a verified admin.
 * Call this as the first statement of every admin-only Server Action.
 *
 * @returns the verified admin's user id.
 */
export async function requireAdmin(): Promise<string> {
  const adminId = await getVerifiedAdminId();
  if (!adminId) {
    throw new UserFacingError("You don't have permission to do this. Please sign in as an admin.");
  }
  return adminId;
}
