import { describe, it, expect, beforeAll } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createSupabaseLikeDb, applyMigration } from "../helpers/pg";
import { ROLE_PERMISSIONS, ROLES, PERMISSIONS } from "@/modules/cms/core/permissions";

/**
 * Runs supabase/migrations/20261128000000_seo_cms.sql against real Postgres
 * (PGlite) — twice, to prove it is idempotent — and checks the security model,
 * constraints, functions and seeds.
 */
let db: PGlite;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  return r.rows[0];
}

async function insertPost(slug: string, extra: Record<string, unknown> = {}): Promise<string> {
  const cols = ["slug", "title", ...Object.keys(extra)];
  const vals = [slug, `Title ${slug}`, ...Object.values(extra)];
  const r = await db.query<{ id: string }>(
    `insert into seo_posts (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
    vals
  );
  return r.rows[0].id;
}

beforeAll(async () => {
  db = await createSupabaseLikeDb();
  await applyMigration(db);
  await applyMigration(db); // idempotent: second run must not fail or duplicate seeds
}, 60_000);

describe("schema", () => {
  it("creates every table from the spec", async () => {
    const expected = [
      "seo_roles", "seo_permissions", "seo_role_permissions", "seo_users", "seo_user_roles",
      "seo_media", "seo_media_variants", "seo_media_usage", "seo_categories", "seo_tags", "seo_authors",
      "seo_post_types", "seo_posts", "seo_post_seo", "seo_post_social", "seo_post_schema", "seo_post_geo_aeo",
      "seo_post_authors", "seo_post_categories", "seo_post_tags", "seo_post_references",
      "seo_post_revisions", "seo_post_autosaves", "seo_edit_locks", "seo_scoring_config", "seo_analysis",
      "seo_links", "seo_redirects", "seo_url_tombstones", "seo_not_found_daily", "seo_sitemap_files",
      "seo_robots_txt_versions", "seo_indexing_submissions", "seo_index_inspections",
      "seo_search_performance_daily", "seo_search_queries_28d", "seo_live_verifications",
      "seo_settings", "seo_settings_history", "seo_integration_credentials", "seo_audit_logs",
      "seo_scheduled_jobs", "seo_wp_post_source", "seo_wp_migration_log",
    ];
    const r = await db.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' and tablename like 'seo\\_%'"
    );
    const actual = new Set(r.rows.map((x) => x.tablename));
    for (const t of expected) expect(actual, t).toContain(t);
  });

  it("names the featured-media foreign key as the spec requires", async () => {
    const r = await one<{ n: number }>(
      "select count(*)::int as n from pg_constraint where conname = 'seo_posts_featured_media_id_fkey'"
    );
    expect(r.n).toBe(1);
  });
});

describe("security model", () => {
  it("enables RLS on every seo_ table, with no policies", async () => {
    const off = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'seo\\_%' and not c.relrowsecurity`
    );
    expect(off.rows).toEqual([]);
    const policies = await one<{ n: number }>(
      "select count(*)::int as n from pg_policies where tablename like 'seo\\_%'"
    );
    expect(policies.n).toBe(0);
  });

  it("gives anon and authenticated no privileges on any seo_ table or the list view", async () => {
    const grants = await db.query<{ grantee: string; table_name: string }>(
      `select grantee, table_name from information_schema.role_table_grants
        where table_schema = 'public' and table_name like 'seo\\_%' and grantee in ('anon', 'authenticated')`
    );
    expect(grants.rows).toEqual([]);
  });

  it("lets service_role read and write", async () => {
    const r = await one<{ ok: boolean }>(
      "select has_table_privilege('service_role', 'public.seo_posts', 'INSERT') as ok"
    );
    expect(r.ok).toBe(true);
  });

  it("does not let anon or authenticated execute the functions", async () => {
    for (const role of ["anon", "authenticated"]) {
      const r = await one<{ ok: boolean }>(
        `select has_function_privilege('${role}', 'public.seo_log_404(text,text,text)', 'EXECUTE') as ok`
      );
      expect(r.ok, role).toBe(false);
    }
  });
});

describe("seeds", () => {
  it("seeds exactly the role/permission matrix defined in permissions.ts", async () => {
    const r = await db.query<{ role_id: string; permission_id: string }>(
      "select role_id, permission_id from seo_role_permissions"
    );
    const fromDb = new Set(r.rows.map((x) => `${x.role_id}:${x.permission_id}`));
    const fromCode = new Set(
      Object.entries(ROLE_PERMISSIONS).flatMap(([role, perms]) => perms.map((p) => `${role}:${p}`))
    );
    expect([...fromDb].sort()).toEqual([...fromCode].sort());
  });

  it("seeds every role and permission defined in code", async () => {
    const roles = await db.query<{ id: string }>("select id from seo_roles");
    expect(roles.rows.map((r) => r.id).sort()).toEqual([...ROLES].sort());
    const perms = await db.query<{ id: string }>("select id from seo_permissions");
    expect(perms.rows.map((r) => r.id).sort()).toEqual([...PERMISSIONS].sort());
  });

  it("seeds settings, one active robots.txt, scoring v1, post types and the media bucket", async () => {
    const keys = await db.query<{ key: string }>("select key from seo_settings order by key");
    expect(keys.rows.map((r) => r.key)).toEqual(["general", "indexing", "llms"]);
    const robots = await db.query<{ content: string }>("select content from seo_robots_txt_versions where active");
    expect(robots.rows).toHaveLength(1);
    expect(robots.rows[0].content).toContain("Disallow: /seo-admin/");
    expect(robots.rows[0].content).toContain("Sitemap: https://immigrationagentnearme.com/sitemap_index.xml");
    const scoring = await one<{ version: number }>("select version from seo_scoring_config where active");
    expect(scoring.version).toBe(1);
    const types = await db.query<{ id: string }>("select id from seo_post_types order by menu_order");
    expect(types.rows.map((r) => r.id)).toEqual([
      "post", "page", "occupation", "visa_subclass", "appeal_review", "success_story", "visa_solution", "city_page",
    ]);
    const bucket = await one<{ public: boolean; file_size_limit: string }>(
      "select public, file_size_limit from storage.buckets where id = 'seo-media'"
    );
    expect(bucket.public).toBe(true);
    expect(Number(bucket.file_size_limit)).toBe(15 * 1024 * 1024);
  });

  it("seeds settings that reproduce the live Rank Math title format", async () => {
    const r = await one<{ value: { titleTemplate: string; siteName: string } }>(
      "select value from seo_settings where key = 'general'"
    );
    expect(r.value.titleTemplate).toBe("%title% %sep% Migration and Visa Solutions - Registered Migration Agents");
    expect(r.value.siteName).toBe("Migration Republic");
  });
});

describe("constraints", () => {
  it("keeps slugs unique across all post types (one root URL namespace)", async () => {
    await insertPost("subclass-189-visa", { post_type: "visa_subclass" });
    await expect(insertPost("subclass-189-visa", { post_type: "post" })).rejects.toThrow(/duplicate key/);
  });

  it("lets a trashed post's slug be reused", async () => {
    await insertPost("old-article", { status: "trashed" });
    await expect(insertPost("old-article")).resolves.toBeTruthy();
  });

  it("rejects malformed slugs, unknown post types and relative legacy paths", async () => {
    await expect(insertPost("Has Spaces")).rejects.toThrow(/check constraint/);
    await expect(insertPost("trailing-", {})).rejects.toThrow(/check constraint/);
    await expect(insertPost("ok-type", { post_type: "nope" })).rejects.toThrow(/foreign key/);
    await expect(insertPost("ok-path", { legacy_path: "no-leading-slash/" })).rejects.toThrow(/check constraint/);
  });

  it("keeps the exact live slugs that look unusual", async () => {
    for (const slug of [
      "metallurgist-skills-assessment-483-186-visa",
      "https-migrationrepublic-com-au-ahmeds-story-subclass-485-temporary-graduate-visa",
      "subclass-888-visa-2",
    ]) {
      await expect(insertPost(slug, { post_type: "page" })).resolves.toBeTruthy();
    }
  });

  it("allows at most 4 additional keywords (5 in total)", async () => {
    const id = await insertPost("kw-cap");
    await expect(
      db.query("insert into seo_post_seo (post_id, additional_keywords) values ($1, $2)", [
        id, JSON.stringify(["a", "b", "c", "d", "e"]),
      ])
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.query("insert into seo_post_seo (post_id, additional_keywords) values ($1, $2)", [id, JSON.stringify(["a", "b", "c", "d"])])
    ).resolves.toBeTruthy();
  });

  it("requires a redirect target except for 410/451", async () => {
    await expect(
      db.query("insert into seo_redirects (source_path, http_code) values ('/a', 301)")
    ).rejects.toThrow(/seo_redirects_target_required/);
    await expect(
      db.query("insert into seo_redirects (source_path, http_code) values ('/gone', 410)")
    ).resolves.toBeTruthy();
  });

  it("stores emails lower-case only", async () => {
    await expect(db.query("insert into seo_users (email) values ('Admin@Example.com')")).rejects.toThrow(/check constraint/);
  });
});

describe("audit log", () => {
  it("is append-only", async () => {
    await db.query("insert into seo_audit_logs (action, entity_type) values ('post.create', 'post')");
    await expect(db.query("update seo_audit_logs set action = 'x'")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from seo_audit_logs")).rejects.toThrow(/append-only/);
    await expect(db.query("truncate seo_audit_logs")).rejects.toThrow(/append-only/);
  });
});

describe("functions", () => {
  it("seo_log_404 counts hits, keeps up to 10 distinct referrers and counts UA classes", async () => {
    for (let i = 0; i < 12; i++) {
      await db.query("select seo_log_404($1, $2, $3)", ["/missing-page/", `https://ref${i}.example/`, "bot"]);
    }
    await db.query("select seo_log_404($1, $2, $3)", ["/missing-page/", "https://ref0.example/", "browser"]);
    const row = await one<{ hits: number; referrers: string[]; ua_classes: Record<string, number> }>(
      "select hits, referrers, ua_classes from seo_not_found_daily where path = '/missing-page/'"
    );
    expect(row.hits).toBe(13);
    expect(row.referrers).toHaveLength(10);
    expect(row.ua_classes).toEqual({ bot: 12, browser: 1 });
  });

  it("seo_claim_job claims due jobs one at a time, oldest first, and skips future jobs", async () => {
    await db.query("insert into seo_scheduled_jobs (event_type, available_at) values ('later', now() + interval '1 hour')");
    await db.query("insert into seo_scheduled_jobs (event_type, available_at) values ('first', now() - interval '2 minutes')");
    await db.query("insert into seo_scheduled_jobs (event_type, available_at) values ('second', now() - interval '1 minute')");
    const a = await db.query<{ event_type: string; status: string; attempts: number }>("select * from seo_claim_job()");
    const b = await db.query<{ event_type: string }>("select * from seo_claim_job()");
    const c = await db.query("select * from seo_claim_job()");
    expect(a.rows[0]).toMatchObject({ event_type: "first", status: "processing", attempts: 1 });
    expect(b.rows[0].event_type).toBe("second");
    expect(c.rows).toEqual([]);
  });

  it("seo_redirect_hit increments hits", async () => {
    const r = await one<{ id: string }>(
      "insert into seo_redirects (source_path, target_url) values ('/old-hit', '/new-hit/') returning id"
    );
    await db.query("select seo_redirect_hit($1)", [r.id]);
    await db.query("select seo_redirect_hit($1)", [r.id]);
    const row = await one<{ hits: string; last_hit_at: string | null }>("select hits, last_hit_at from seo_redirects where id = $1", [r.id]);
    expect(Number(row.hits)).toBe(2);
    expect(row.last_hit_at).not.toBeNull();
  });

  it("updated_at moves on update", async () => {
    const id = await insertPost("touch-me");
    const before = await one<{ updated_at: Date }>("select updated_at from seo_posts where id = $1", [id]);
    await new Promise((r) => setTimeout(r, 15));
    await db.query("update seo_posts set title = 'changed' where id = $1", [id]);
    const after = await one<{ updated_at: Date }>("select updated_at from seo_posts where id = $1", [id]);
    expect(new Date(after.updated_at).getTime()).toBeGreaterThan(new Date(before.updated_at).getTime());
  });
});

describe("seo_post_list view", () => {
  it("counts internal, external and incoming links from distinct published posts only", async () => {
    const target = await insertPost("list-target", { status: "published" });
    const src1 = await insertPost("list-src-1", { status: "published" });
    const src2 = await insertPost("list-src-2", { status: "draft" });
    const link = (src: string, internal: boolean, to: string | null) =>
      db.query(
        "insert into seo_links (source_post_id, target_url, target_url_normalized, target_post_id, is_internal) values ($1,$2,$2,$3,$4)",
        [src, "https://x/", to, internal]
      );
    await link(src1, true, target);
    await link(src1, true, target); // same source twice → counted once
    await link(src2, true, target); // draft source → not counted
    await link(target, true, target); // self link → not counted
    await link(target, false, null);
    const row = await one<{ links_incoming: string; links_internal: string; links_external: string; month: string; robots_index: boolean }>(
      "select * from seo_post_list where id = $1", [target]
    );
    expect(Number(row.links_incoming)).toBe(1);
    expect(Number(row.links_internal)).toBe(1);
    expect(Number(row.links_external)).toBe(1);
    expect(row.month).toMatch(/^\d{4}-\d{2}$/);
    expect(row.robots_index).toBe(true);
  });
});
