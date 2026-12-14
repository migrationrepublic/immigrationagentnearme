import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Query } from "../helpers/fake-supabase";

/**
 * CMS services against an in-memory store: single sign-on provisioning,
 * Users & Roles rules, and settings save with impact confirmation.
 */

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({
  users: [] as Row[],
  userRoles: [] as { user_id: string; role_id: string }[],
  audit: [] as Row[],
  settings: new Map<string, unknown>(),
  history: [] as Row[],
  postSeo: [] as Row[],
  postSeoUpdates: [] as { patch: Row; postId: unknown }[],
  seq: 0,
  respond: null as unknown as (q: Query) => { data?: unknown; error?: unknown } | undefined,
}));

vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const fake = createFakeSupabase((q) => store.respond(q));
  return { supabaseServer: { from: fake.from } };
});
vi.mock("@/lib/supabase/server", () => ({ createClientForAction: vi.fn() }));
vi.mock("@/config/env", () => ({ env: { SEO_ENCRYPTION_KEY: "a-very-long-test-encryption-key", SUPABASE_SERVICE_ROLE_KEY: "svc" } }));

import { authDeps, getSeoAuthUncached } from "@/modules/cms/services/auth";
import { updateUser, listUsers } from "@/modules/cms/services/users";
import { saveGeneralSettings, clearSettingsCache } from "@/modules/cms/services/settings";
import { permissionsForRoles, type Role } from "@/modules/cms/core/permissions";
import { textHash } from "@/modules/cms/services/crypto";

const eq = (q: Query, col: string) => q.filters.find(([m, c]) => m === "eq" && c === col)?.[2];
const neq = (q: Query, col: string) => q.filters.find(([m, c]) => m === "neq" && c === col)?.[2];

function withRoles(u: Row) {
  return { ...u, seo_user_roles: store.userRoles.filter((r) => r.user_id === u.id).map((r) => ({ role_id: r.role_id })) };
}

function defaultRespond(q: Query) {
  if (q.table === "seo_users") {
    if (q.op === "select") {
      const email = eq(q, "email");
      const id = eq(q, "id");
      const ins = q.filters.find(([m, c]) => m === "in" && c === "id")?.[2] as string[] | undefined;
      let rows = store.users;
      if (email !== undefined) rows = rows.filter((u) => u.email === email);
      if (id !== undefined) rows = rows.filter((u) => u.id === id);
      if (ins) rows = rows.filter((u) => ins.includes(u.id as string));
      const out = rows.map(withRoles);
      return { data: q.terminal === "many" ? out : out[0] ?? null };
    }
    if (q.op === "insert") {
      const raw = q.payload as Row;
      if (store.users.some((u) => u.email === raw.email)) return { error: { code: "23505", message: "dup" } };
      const row = { id: `user-${++store.seq}`, status: "active", last_login_at: null, created_at: new Date().toISOString(), name: "", ...raw };
      store.users.push(row);
      return { data: row };
    }
    if (q.op === "update") {
      const id = eq(q, "id");
      store.users.filter((u) => u.id === id).forEach((u) => Object.assign(u, q.payload as Row));
      return { data: null };
    }
  }
  if (q.table === "seo_user_roles") {
    if (q.op === "delete") {
      const uid = eq(q, "user_id");
      store.userRoles = store.userRoles.filter((r) => r.user_id !== uid);
      return { data: null };
    }
    if (q.op === "insert") {
      const rows = Array.isArray(q.payload) ? q.payload : [q.payload];
      store.userRoles.push(...(rows as { user_id: string; role_id: string }[]));
      return { data: null };
    }
    if (q.op === "select") {
      // active super admins other than `neq user_id`
      const exclude = neq(q, "user_id");
      const rows = store.userRoles
        .filter((r) => r.role_id === eq(q, "role_id") && r.user_id !== exclude)
        .filter((r) => store.users.find((u) => u.id === r.user_id)?.status === "active");
      return { data: rows };
    }
  }
  if (q.table === "seo_audit_logs" && q.op === "insert") {
    store.audit.push(q.payload as Row);
    return { data: null };
  }
  if (q.table === "seo_settings") {
    if (q.op === "select") return { data: store.settings.has(eq(q, "key") as string) ? { value: store.settings.get(eq(q, "key") as string) } : null };
    if (q.op === "upsert") {
      const p = q.payload as { key: string; value: unknown };
      store.settings.set(p.key, p.value);
      return { data: null };
    }
  }
  if (q.table === "seo_settings_history" && q.op === "insert") {
    store.history.push(q.payload as Row);
    return { data: null };
  }
  if (q.table === "seo_post_seo") {
    if (q.op === "select") return { data: store.postSeo };
    if (q.op === "update") {
      store.postSeoUpdates.push({ patch: q.payload as Row, postId: eq(q, "post_id") });
      return { data: null };
    }
  }
  return { data: null };
}

function seedUser(email: string, roles: Role[], extra: Row = {}) {
  const id = `user-${++store.seq}`;
  store.users.push({ id, email, name: email.split("@")[0], status: "active", last_login_at: null, created_at: new Date().toISOString(), ...extra });
  for (const role_id of roles) store.userRoles.push({ user_id: id, role_id });
  return id;
}

const actor = (id: string, roles: Role[]) => ({
  id, email: `${id}@x.co`, name: id, status: "active" as const, roles, permissions: permissionsForRoles(roles), authUserId: id,
});

beforeEach(() => {
  store.users = [];
  store.userRoles = [];
  store.audit = [];
  store.settings = new Map();
  store.history = [];
  store.postSeo = [];
  store.postSeoUpdates = [];
  store.respond = defaultRespond;
  clearSettingsCache();
  vi.restoreAllMocks();
});

describe("single sign-on (spec §3.1)", () => {
  const identity = (email: string | null) => vi.spyOn(authDeps, "readIdentity").mockResolvedValue(email === null ? null : { sub: "auth-1", email, name: "Ali" });
  const host = (role: "admin" | "manager" | null) => vi.spyOn(authDeps, "hostRole").mockResolvedValue(role);

  it("signed_out without a verified session", async () => {
    identity(null);
    await expect(getSeoAuthUncached()).resolves.toEqual({ user: null, reason: "signed_out" });
  });

  it("creates a host admin as super_admin on first visit, audited", async () => {
    identity("owner@migrationrepublic.com.au");
    host("admin");
    const res = await getSeoAuthUncached();
    expect(res.user?.roles).toEqual(["super_admin"]);
    expect(res.user?.permissions).toContain("gsc.connect");
    expect(store.users).toHaveLength(1);
    expect(store.audit.map((a) => a.action)).toContain("user.provision");
  });

  it("creates a host manager as editor", async () => {
    identity("staff@migrationrepublic.com.au");
    host("manager");
    expect((await getSeoAuthUncached()).user?.roles).toEqual(["editor"]);
  });

  it("gives no access to a login that is not a host admin or manager, and creates nothing", async () => {
    identity("client@example.com");
    host(null);
    await expect(getSeoAuthUncached()).resolves.toEqual({ user: null, reason: "no_access" });
    expect(store.users).toHaveLength(0);
  });

  it("refuses a disabled account even with a valid host session", async () => {
    seedUser("owner@migrationrepublic.com.au", ["super_admin"], { status: "disabled" });
    identity("owner@migrationrepublic.com.au");
    host("admin");
    await expect(getSeoAuthUncached()).resolves.toEqual({ user: null, reason: "disabled" });
  });

  it("gives a host admin with a role-less row super_admin; others get no access", async () => {
    seedUser("owner@migrationrepublic.com.au", []);
    identity("owner@migrationrepublic.com.au");
    host("admin");
    expect((await getSeoAuthUncached()).user?.roles).toEqual(["super_admin"]);

    seedUser("other@migrationrepublic.com.au", []);
    identity("other@migrationrepublic.com.au");
    host(null);
    expect((await getSeoAuthUncached()).user).toBeNull();
  });

  it("uses the stored role for an existing user (not the host role)", async () => {
    seedUser("writer@migrationrepublic.com.au", ["author"]);
    identity("writer@migrationrepublic.com.au");
    host("admin");
    const res = await getSeoAuthUncached();
    expect(res.user?.roles).toEqual(["author"]);
    expect(res.user?.permissions).not.toContain("post.publish");
  });

  it("updates last_login_at at most every 10 minutes", async () => {
    const recent = new Date(Date.now() - 60_000).toISOString();
    const id = seedUser("owner@migrationrepublic.com.au", ["super_admin"], { last_login_at: recent });
    identity("owner@migrationrepublic.com.au");
    host("admin");
    await getSeoAuthUncached();
    expect(store.users.find((u) => u.id === id)!.last_login_at).toBe(recent);

    store.users.find((u) => u.id === id)!.last_login_at = new Date(Date.now() - 11 * 60_000).toISOString();
    await getSeoAuthUncached();
    expect(Date.parse(store.users.find((u) => u.id === id)!.last_login_at as string)).toBeGreaterThan(Date.now() - 5_000);
  });
});

describe("Users & Roles rules (spec §7.14)", () => {
  it("only a Super Admin can change a Super Admin or grant that role", async () => {
    const superId = seedUser("super@x.co", ["super_admin"]);
    const editorId = seedUser("ed@x.co", ["editor"]);
    const admin = actor(seedUser("admin@x.co", ["admin"]), ["admin"]);
    await expect(updateUser({ id: superId, role: "editor" }, admin)).rejects.toMatchObject({ status: 403, message: "Only a Super Admin can change Super Admins." });
    await expect(updateUser({ id: editorId, role: "super_admin" }, admin)).rejects.toMatchObject({ status: 403 });
  });

  it("nobody can demote or disable their own account", async () => {
    const me = seedUser("me@x.co", ["super_admin"]);
    seedUser("other-super@x.co", ["super_admin"]);
    const a = actor(me, ["super_admin"]);
    await expect(updateUser({ id: me, role: "admin" }, a)).rejects.toMatchObject({ status: 422, message: "You cannot demote or disable your own account." });
    await expect(updateUser({ id: me, status: "disabled" }, a)).rejects.toMatchObject({ status: 422 });
  });

  it("keeps at least one active Super Admin", async () => {
    const onlySuper = seedUser("only@x.co", ["super_admin"]);
    const otherSuperDisabled = seedUser("off@x.co", ["super_admin"], { status: "disabled" });
    const a = actor(otherSuperDisabled, ["super_admin"]);
    await expect(updateUser({ id: onlySuper, status: "disabled" }, a)).rejects.toMatchObject({ message: "At least one active Super Admin is required." });
  });

  it("changes a role, audits before/after", async () => {
    const target = seedUser("writer@x.co", ["author"]);
    const a = actor(seedUser("admin@x.co", ["admin"]), ["admin"]);
    const res = await updateUser({ id: target, role: "editor" }, a, { ip: "1.1.1.1", userAgent: "UA" });
    expect(res.role).toBe("editor");
    expect(store.userRoles.filter((r) => r.user_id === target).map((r) => r.role_id)).toEqual(["editor"]);
    const entry = store.audit.find((x) => x.action === "user.update")!;
    expect(entry.before).toMatchObject({ role: "author" });
    expect(entry.after).toMatchObject({ role: "editor" });
  });

  it("rejects unknown roles and statuses", async () => {
    const a = actor(seedUser("admin@x.co", ["super_admin"]), ["super_admin"]);
    await expect(updateUser({ id: "x", role: "owner" }, a)).rejects.toMatchObject({ status: 422 });
    await expect(updateUser({ id: "x", status: "paused" }, a)).rejects.toMatchObject({ status: 422 });
  });

  it("lists users with one primary role and the role help text", async () => {
    seedUser("a@x.co", ["editor", "seo_manager"]);
    const { users, roles } = await listUsers();
    expect(users[0].role).toBe("seo_manager");
    expect(roles.find((r) => r.id === "author")?.help).toBe("Write own drafts and submit for review");
  });
});

describe("settings save (spec §7.13)", () => {
  const a = () => actor("user-1", ["super_admin"]);
  const base = {
    siteName: "Migration Republic", titleSeparator: "hyphen",
    titleTemplate: "%title% %sep% Migration and Visa Solutions - Registered Migration Agents",
    trashRetentionDays: 30, minWords: 300, autoTocMinH2: 0, organization: {},
  };

  beforeEach(() => {
    store.settings.set("general", base);
    store.postSeo = [
      { post_id: "p1", seo_title_raw: null, meta_description_raw: "Manual description", seo_posts: { title: "Partner Visa Guide", status: "published" } },
      { post_id: "p2", seo_title_raw: "Manual Title", meta_description_raw: null, seo_posts: { title: "Other", status: "published" } },
    ];
  });

  it("returns 422 with the first validation message", async () => {
    await expect(saveGeneralSettings({ ...base, titleTemplate: "no var" }, { confirm: false, actor: a() })).rejects.toMatchObject({
      status: 422, message: "The title template must contain %title%.",
    });
  });

  it("asks for confirmation when template-driven titles of published posts would change", async () => {
    const next = { ...base, titleTemplate: "%title% %sep% %sitename%" };
    const err = await saveGeneralSettings(next, { confirm: false, actor: a() }).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.extra.needsConfirmation).toBe(true);
    expect(err.extra.impact).toMatchObject({ titles: 1, descriptions: 0 });
    expect(err.extra.impact.examples[0]).toEqual({
      post_id: "p1",
      before: "Partner Visa Guide - Migration and Visa Solutions - Registered Migration Agents",
      after: "Partner Visa Guide - Migration Republic",
    });
    expect(store.history).toHaveLength(0); // nothing saved
  });

  it("on confirm: saves, versions, recomputes only template-driven values, audits", async () => {
    const next = { ...base, titleTemplate: "%title% %sep% %sitename%" };
    const res = await saveGeneralSettings(next, { confirm: true, actor: a() });
    expect(res.settings.titleTemplate).toBe("%title% %sep% %sitename%");
    expect(store.history).toHaveLength(1);
    expect(store.postSeoUpdates).toEqual([
      { postId: "p1", patch: { seo_title_effective: "Partner Visa Guide - Migration Republic", seo_title_hash: textHash("Partner Visa Guide - Migration Republic") } },
    ]); // p2 has a manual title: untouched
    expect(store.audit.map((x) => x.action)).toContain("settings.seo_update");
  });

  it("saves without confirmation when no published title changes", async () => {
    const res = await saveGeneralSettings({ ...base, minWords: 500 }, { confirm: false, actor: a() });
    expect(res.settings.minWords).toBe(500);
    expect(store.postSeoUpdates).toHaveLength(0);
  });
});
