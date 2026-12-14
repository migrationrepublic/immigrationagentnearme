import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

/**
 * Real Postgres (PGlite, WebAssembly) with the minimum Supabase scaffolding the
 * migrations expect: the anon/authenticated/service_role roles and the
 * storage.buckets table. Used to prove migrations run, are idempotent and
 * produce the right constraints, functions and security settings.
 */
export const CMS_MIGRATION = fileURLToPath(
  new URL("../../supabase/migrations/20261128000000_seo_cms.sql", import.meta.url)
);

export async function createSupabaseLikeDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
  `);
  return db;
}

export const POST_TYPES_TRIM_MIGRATION = fileURLToPath(
  new URL("../../supabase/migrations/20261129000000_seo_post_types_trim.sql", import.meta.url)
);

export const KEYWORDS_LIMIT_MIGRATION = fileURLToPath(
  new URL("../../supabase/migrations/20261205000000_seo_focus_keywords_limit.sql", import.meta.url)
);

export const RANK_MATH_SNAPSHOT_MIGRATION = fileURLToPath(
  new URL("../../supabase/migrations/20261206000000_seo_rank_math_snapshot.sql", import.meta.url)
);

export async function applyMigration(db: PGlite, file = CMS_MIGRATION): Promise<void> {
  await db.exec(readFileSync(file, "utf8"));
}
