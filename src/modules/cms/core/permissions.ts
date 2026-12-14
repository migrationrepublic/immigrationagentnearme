/**
 * SEO Admin roles and permissions (spec §3.4). Browser-safe: no server imports.
 *
 * The same matrix is seeded in supabase/migrations/20261128000000_seo_cms.sql;
 * tests/cms/migration.test.ts fails if the two ever differ.
 */

export const ROLES = ["super_admin", "admin", "seo_manager", "editor", "author"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "post.read",
  "post.create",
  "post.edit",
  "post.edit_any",
  "post.publish",
  "post.delete",
  "post.delete_permanent",
  "seo.edit",
  "seo.edit_advanced",
  "seo.reports",
  "robots.edit",
  "redirects.edit",
  "sitemaps.manage",
  "indexing.submit",
  "gsc.connect",
  "schema.edit",
  "schema.edit_custom",
  "taxonomy.manage",
  "authors.manage",
  "media.upload",
  "media.edit",
  "media.delete",
  "settings.seo_global",
  "settings.permalinks",
  "users.manage",
  "audit.read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL: Role[] = ["super_admin", "admin", "seo_manager", "editor", "author"];

/** permission → roles that hold it (the spec table, column by column). */
const MATRIX: Record<Permission, Role[]> = {
  "post.read": ALL,
  "post.create": ALL,
  "post.edit": ALL,
  "post.edit_any": ["super_admin", "admin", "seo_manager", "editor"],
  "post.publish": ["super_admin", "admin", "seo_manager", "editor"],
  "post.delete": ["super_admin", "admin", "editor"],
  "post.delete_permanent": ["super_admin", "admin"],
  "seo.edit": ALL,
  "seo.edit_advanced": ["super_admin", "admin", "seo_manager"],
  "seo.reports": ["super_admin", "admin", "seo_manager", "editor"],
  "robots.edit": ["super_admin", "seo_manager"],
  "redirects.edit": ["super_admin", "admin", "seo_manager"],
  "sitemaps.manage": ["super_admin", "admin", "seo_manager"],
  "indexing.submit": ["super_admin", "admin", "seo_manager", "editor"],
  "gsc.connect": ["super_admin"],
  "schema.edit": ["super_admin", "admin", "seo_manager", "editor"],
  "schema.edit_custom": ["super_admin", "admin", "seo_manager"],
  "taxonomy.manage": ["super_admin", "admin", "seo_manager", "editor"],
  "authors.manage": ["super_admin", "admin", "seo_manager"],
  "media.upload": ALL,
  "media.edit": ["super_admin", "admin", "seo_manager", "editor"],
  "media.delete": ["super_admin", "admin", "editor"],
  "settings.seo_global": ["super_admin", "admin", "seo_manager"],
  "settings.permalinks": ["super_admin"],
  "users.manage": ["super_admin", "admin"],
  "audit.read": ["super_admin", "admin", "seo_manager"],
};

/** role → permissions it holds. */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = Object.fromEntries(
  ROLES.map((role) => [role, PERMISSIONS.filter((p) => MATRIX[p].includes(role))])
) as Record<Role, Permission[]>;

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  seo_manager: "SEO Manager",
  editor: "Editor",
  author: "Author",
};

/** Shown on the Users screen ("Can do" column and role tooltip). */
export const ROLE_HELP: Record<Role, string> = {
  super_admin: "Everything, including integrations and permalinks",
  admin: "Posts, SEO, redirects, media and users (not robots.txt or integrations)",
  seo_manager: "All SEO, schema, redirects and robots.txt",
  editor: "Write, publish and manage content",
  author: "Write own drafts and submit for review",
};

/** Only these roles may edit Custom HTML blocks, custom JSON-LD and take over edit locks. */
export const ADMIN_ROLES: readonly Role[] = ["super_admin", "admin", "seo_manager"];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && (PERMISSIONS as readonly string[]).includes(value);
}

/** A user's permissions are the union of their roles' permissions. */
export function permissionsForRoles(roles: readonly Role[]): Permission[] {
  const set = new Set<Permission>();
  for (const role of roles) for (const p of ROLE_PERMISSIONS[role] ?? []) set.add(p);
  return PERMISSIONS.filter((p) => set.has(p));
}

export interface PermissionHolder {
  roles: readonly Role[];
  permissions: readonly Permission[];
}

export function can(user: PermissionHolder | null | undefined, permission: Permission): boolean {
  return !!user && user.permissions.includes(permission);
}

export function isAdminRoleUser(user: PermissionHolder | null | undefined): boolean {
  return !!user && user.roles.some((r) => ADMIN_ROLES.includes(r));
}

/**
 * Object rule (§3.4): `post.edit_any` edits anything; otherwise the user needs
 * `post.edit`, must be the post's creator, and the post must still be a draft
 * or pending review.
 */
export function canEditPost(
  user: (PermissionHolder & { id: string }) | null | undefined,
  post: { created_by: string | null; status: string }
): boolean {
  if (!user) return false;
  if (can(user, "post.edit_any")) return true;
  return (
    can(user, "post.edit") &&
    post.created_by === user.id &&
    (post.status === "draft" || post.status === "pending_review")
  );
}
