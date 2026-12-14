import "server-only";
import { isRole, ROLE_HELP, ROLE_LABELS, ROLES, type Role } from "../core/permissions";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";

/** Users & Roles (spec §7.14). Each user has one role on this screen. */

export interface SeoUserListItem {
  id: string;
  email: string;
  name: string;
  status: "active" | "disabled";
  role: Role | null;
  last_login_at: string | null;
  created_at: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  status: "active" | "disabled";
  last_login_at: string | null;
  created_at: string;
  seo_user_roles: { role_id: string }[] | null;
}

const primaryRole = (row: UserRow): Role | null => {
  const roles = (row.seo_user_roles ?? []).map((r) => r.role_id).filter(isRole);
  // Highest-privilege role first (ROLES is ordered from most to least privileged).
  return ROLES.find((r) => roles.includes(r)) ?? null;
};

export async function listUsers() {
  const rows = must(
    await db()
      .from("seo_users")
      .select("id, email, name, status, last_login_at, created_at, seo_user_roles(role_id)")
      .order("created_at", { ascending: true }),
    "load the users"
  ) as unknown as UserRow[];
  const users: SeoUserListItem[] = rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    status: r.status,
    role: primaryRole(r),
    last_login_at: r.last_login_at,
    created_at: r.created_at,
  }));
  const roles = ROLES.map((id) => ({ id, name: ROLE_LABELS[id], help: ROLE_HELP[id] }));
  return { users, roles };
}

async function countActiveSuperAdmins(excludeUserId: string): Promise<number> {
  const rows = must(
    await db()
      .from("seo_user_roles")
      .select("user_id, seo_users!inner(status)")
      .eq("role_id", "super_admin")
      .eq("seo_users.status", "active")
      .neq("user_id", excludeUserId),
    "check the remaining Super Admins"
  ) as unknown as { user_id: string }[];
  return new Set(rows.map((r) => r.user_id)).size;
}

export interface UserUpdateInput {
  id?: unknown;
  role?: unknown;
  status?: unknown;
}

export async function updateUser(input: UserUpdateInput, actor: SeoUser, meta?: RequestMeta): Promise<SeoUserListItem> {
  const id = typeof input.id === "string" ? input.id : "";
  if (!id) throw new SeoError(422, "validation_error", "Choose a user to update.");
  if (input.role !== undefined && !isRole(input.role)) throw new SeoError(422, "validation_error", "Choose a valid role.");
  if (input.status !== undefined && input.status !== "active" && input.status !== "disabled") {
    throw new SeoError(422, "validation_error", "Choose a valid status.");
  }
  const newRole = input.role as Role | undefined;
  const newStatus = input.status as "active" | "disabled" | undefined;

  const row = mustFind(
    await db()
      .from("seo_users")
      .select("id, email, name, status, last_login_at, created_at, seo_user_roles(role_id)")
      .eq("id", id)
      .maybeSingle(),
    "load the user",
    "user"
  ) as unknown as UserRow;
  const currentRole = primaryRole(row);

  const roleChanges = newRole !== undefined && newRole !== currentRole;
  const statusChanges = newStatus !== undefined && newStatus !== row.status;
  if (!roleChanges && !statusChanges) {
    return { ...row, role: currentRole };
  }

  const actorIsSuper = actor.roles.includes("super_admin");
  if (!actorIsSuper && (currentRole === "super_admin" || newRole === "super_admin")) {
    throw new SeoError(403, "forbidden", "Only a Super Admin can change Super Admins.");
  }
  if (id === actor.id && (roleChanges || newStatus === "disabled")) {
    throw new SeoError(422, "validation_error", "You cannot demote or disable your own account.");
  }
  const losesActiveSuper =
    currentRole === "super_admin" && row.status === "active" && ((roleChanges && newRole !== "super_admin") || newStatus === "disabled");
  if (losesActiveSuper && (await countActiveSuperAdmins(id)) === 0) {
    throw new SeoError(422, "validation_error", "At least one active Super Admin is required.");
  }

  if (roleChanges) {
    must(await db().from("seo_user_roles").delete().eq("user_id", id), "update the role");
    must(await db().from("seo_user_roles").insert({ user_id: id, role_id: newRole }), "update the role");
  }
  if (statusChanges) {
    must(await db().from("seo_users").update({ status: newStatus }).eq("id", id), "update the account status");
  }

  const after = { role: roleChanges ? newRole! : currentRole, status: statusChanges ? newStatus! : row.status };
  await logAudit({
    actorId: actor.id,
    actorRole: actor.roles.join(","),
    action: "user.update",
    entityType: "user",
    entityId: id,
    beforeState: { email: row.email, role: currentRole, status: row.status },
    afterState: { email: row.email, ...after },
    meta,
  });
  return { ...row, role: after.role, status: after.status };
}
