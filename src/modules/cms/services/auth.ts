import "server-only";
import { cache } from "react";
import { createClientForAction } from "@/lib/supabase/server";
import { isRole, permissionsForRoles, type Permission, type Role } from "../core/permissions";
import { db, must } from "./db";
import { logAudit } from "./audit";

/**
 * Single sign-on with the site's existing admin login (spec §3.1). There is no
 * separate password store: the Supabase Auth session is verified with
 * getClaims() (never getSession()), then mapped to an SEO Admin user.
 */

export interface SeoUser {
  id: string;
  email: string;
  name: string;
  status: "active" | "disabled";
  roles: Role[];
  permissions: Permission[];
  /** Supabase Auth user id (JWT `sub`). */
  authUserId: string;
}

export type SeoAuthResult =
  | { user: SeoUser }
  | { user: null; reason: "signed_out" | "no_access" | "disabled" };

/** How the host application classifies this login. Only host admins/managers get SEO access. */
export type HostRole = "admin" | "manager" | null;

const LAST_LOGIN_THROTTLE_MS = 10 * 60 * 1000;

interface VerifiedIdentity {
  sub: string;
  email: string | null;
  name: string | null;
}

/** Overridable in tests. */
export const authDeps = {
  async readIdentity(): Promise<VerifiedIdentity | null> {
    const supabase = await createClientForAction();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims as
      | { sub?: string; email?: string; user_metadata?: { full_name?: string; name?: string } }
      | undefined;
    if (error || !claims?.sub) return null;
    return {
      sub: claims.sub,
      email: claims.email ? claims.email.toLowerCase() : null,
      name: claims.user_metadata?.full_name || claims.user_metadata?.name || null,
    };
  },

  /** Host role from the existing CRM `admins` table. */
  async hostRole(authUserId: string): Promise<HostRole> {
    const { data, error } = await db().from("admins").select("role").eq("id", authUserId).maybeSingle();
    if (error) {
      console.error("[cms/auth] host role lookup failed:", error);
      return null;
    }
    if (!data) return null;
    return data.role === "manager" ? "manager" : "admin";
  },
};

interface UserRow {
  id: string;
  email: string;
  name: string;
  status: "active" | "disabled";
  last_login_at: string | null;
  seo_user_roles: { role_id: string }[] | null;
}

async function loadUserByEmail(email: string): Promise<UserRow | null> {
  return must(
    await db()
      .from("seo_users")
      .select("id, email, name, status, last_login_at, seo_user_roles(role_id)")
      .eq("email", email)
      .maybeSingle(),
    "load your SEO Admin account"
  ) as UserRow | null;
}

async function setRoles(userId: string, roles: Role[]): Promise<void> {
  must(await db().from("seo_user_roles").delete().eq("user_id", userId), "update user roles");
  if (roles.length) {
    must(
      await db().from("seo_user_roles").insert(roles.map((role_id) => ({ user_id: userId, role_id }))),
      "update user roles"
    );
  }
}

/** First visit of a host admin/manager: create their SEO Admin account. */
async function provisionUser(identity: VerifiedIdentity & { email: string }, role: Role): Promise<UserRow | null> {
  const name = identity.name ?? identity.email.split("@")[0];
  const { data, error } = await db().from("seo_users").insert({ email: identity.email, name }).select("id").single();
  if (error) {
    if (error.code === "23505") return loadUserByEmail(identity.email); // created concurrently
    must({ data: null, error }, "create your SEO Admin account");
  }
  const id = (data as { id: string }).id;
  await setRoles(id, [role]);
  await logAudit({
    actorId: id,
    actorRole: role,
    action: "user.provision",
    entityType: "user",
    entityId: id,
    afterState: { email: identity.email, role, source: "single_sign_on" },
  });
  return loadUserByEmail(identity.email);
}

async function resolveSeoAuth(): Promise<SeoAuthResult> {
  const identity = await authDeps.readIdentity();
  if (!identity) return { user: null, reason: "signed_out" };
  if (!identity.email) return { user: null, reason: "no_access" };
  const email = identity.email;

  const host = await authDeps.hostRole(identity.sub);
  let row = await loadUserByEmail(email);

  if (!row) {
    if (host === "admin") row = await provisionUser({ ...identity, email }, "super_admin");
    else if (host === "manager") row = await provisionUser({ ...identity, email }, "editor");
    else return { user: null, reason: "no_access" };
    if (!row) return { user: null, reason: "no_access" };
  }

  if (row.status === "disabled") return { user: null, reason: "disabled" };

  let roles = (row.seo_user_roles ?? []).map((r) => r.role_id).filter(isRole);
  if (roles.length === 0) {
    if (host !== "admin") return { user: null, reason: "no_access" };
    await setRoles(row.id, ["super_admin"]);
    roles = ["super_admin"];
  }

  const lastLogin = row.last_login_at ? Date.parse(row.last_login_at) : 0;
  if (Date.now() - lastLogin > LAST_LOGIN_THROTTLE_MS) {
    const { error } = await db().from("seo_users").update({ last_login_at: new Date().toISOString() }).eq("id", row.id);
    if (error) console.error("[cms/auth] last_login_at update failed:", error);
  }

  return {
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      status: row.status,
      roles,
      permissions: permissionsForRoles(roles),
      authUserId: identity.sub,
    },
  };
}

/** Per-request memoised (React cache) — safe to call from layouts, pages and handlers. */
export const getSeoAuth = cache(resolveSeoAuth);

/** Uncached variant for code paths outside a React request scope (and tests). */
export const getSeoAuthUncached = resolveSeoAuth;
