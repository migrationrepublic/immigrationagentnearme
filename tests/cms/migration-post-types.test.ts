import { describe, it, expect } from "vitest";
import { applyMigration, createSupabaseLikeDb, POST_TYPES_TRIM_MIGRATION } from "../helpers/pg";

/** 20261129000000: Pages and City Pages leave the CMS, but never at the cost of content. */
describe("post types trim migration", () => {
  it("removes unused Pages / City Pages and keeps the CMS types; runs twice safely", async () => {
    const db = await createSupabaseLikeDb();
    await applyMigration(db);
    await applyMigration(db, POST_TYPES_TRIM_MIGRATION);
    await applyMigration(db, POST_TYPES_TRIM_MIGRATION);
    const ids = (await db.query<{ id: string }>("select id from seo_post_types order by menu_order")).rows.map((r) => r.id);
    expect(ids).toEqual(["post", "occupation", "visa_subclass", "appeal_review", "success_story", "visa_solution"]);
  }, 60_000);

  it("keeps a type that still has content", async () => {
    const db = await createSupabaseLikeDb();
    await applyMigration(db);
    await db.query("insert into seo_posts (slug, title, post_type) values ('about-us', 'About', 'page')");
    await applyMigration(db, POST_TYPES_TRIM_MIGRATION);
    const ids = (await db.query<{ id: string }>("select id from seo_post_types")).rows.map((r) => r.id);
    expect(ids).toContain("page");
    expect(ids).not.toContain("city_page");
  }, 60_000);
});

describe("post types trim migration in the wrong database", () => {
  it("changes nothing and does not fail when the CMS tables are missing", async () => {
    const db = await createSupabaseLikeDb();
    await expect(applyMigration(db, POST_TYPES_TRIM_MIGRATION)).resolves.toBeUndefined();
  }, 60_000);
});

describe("focus keywords limit migration", () => {
  it("allows 9 additional keywords (10 total), still rejects 10, and runs twice", async () => {
    const { KEYWORDS_LIMIT_MIGRATION } = await import("../helpers/pg");
    const db = await createSupabaseLikeDb();
    await applyMigration(db);
    const id = (await db.query<{ id: string }>("insert into seo_posts (slug, title) values ('k', 'K') returning id")).rows[0].id;
    const six = JSON.stringify(["a", "b", "c", "d", "e"]);
    await expect(db.query("insert into seo_post_seo (post_id, additional_keywords) values ($1, $2::jsonb)", [id, six])).rejects.toThrow();
    await applyMigration(db, KEYWORDS_LIMIT_MIGRATION);
    await applyMigration(db, KEYWORDS_LIMIT_MIGRATION);
    await db.query("insert into seo_post_seo (post_id, additional_keywords) values ($1, $2::jsonb)", [id, JSON.stringify(["a", "b", "c", "d", "e", "f", "g", "h", "i"])]);
    await expect(db.query("update seo_post_seo set additional_keywords = $2::jsonb where post_id = $1", [id, JSON.stringify(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"])])).rejects.toThrow();
  }, 60_000);
});

describe("Rank Math snapshot migration", () => {
  it("adds a nullable rank_math object, accepts a 0–100 score, rejects others, and runs twice", async () => {
    const { RANK_MATH_SNAPSHOT_MIGRATION } = await import("../helpers/pg");
    const db = await createSupabaseLikeDb();
    await applyMigration(db);
    await applyMigration(db, RANK_MATH_SNAPSHOT_MIGRATION);
    await applyMigration(db, RANK_MATH_SNAPSHOT_MIGRATION);
    const id = (await db.query<{ id: string }>("insert into seo_posts (slug, title) values ('r', 'R') returning id")).rows[0].id;
    await db.query("insert into seo_post_seo (post_id) values ($1)", [id]);
    expect((await db.query<{ rank_math: unknown }>("select rank_math from seo_post_seo where post_id = $1", [id])).rows[0].rank_math).toBeNull();
    const snap = { score: 95, autoDescription: "x", contentHash: "a", primaryKeyword: "k", seoHash: "b" };
    await db.query("update seo_post_seo set rank_math = $2::jsonb where post_id = $1", [id, JSON.stringify(snap)]);
    await db.query("update seo_post_seo set rank_math = $2::jsonb where post_id = $1", [id, JSON.stringify({ ...snap, score: null })]);
    await expect(db.query("update seo_post_seo set rank_math = $2::jsonb where post_id = $1", [id, JSON.stringify({ ...snap, score: 101 })])).rejects.toThrow();
    await expect(db.query("update seo_post_seo set rank_math = $2::jsonb where post_id = $1", [id, JSON.stringify([1])])).rejects.toThrow();
  }, 60_000);
});

describe("schema image control (same migration)", () => {
  it("adds schema_image defaulting to 'auto' and accepts only auto/none", async () => {
    const { KEYWORDS_LIMIT_MIGRATION } = await import("../helpers/pg");
    const db = await createSupabaseLikeDb();
    await applyMigration(db);
    await applyMigration(db, KEYWORDS_LIMIT_MIGRATION);
    await applyMigration(db, KEYWORDS_LIMIT_MIGRATION);
    const id = (await db.query<{ id: string }>("insert into seo_posts (slug, title) values ('s', 'S') returning id")).rows[0].id;
    await db.query("insert into seo_post_schema (post_id) values ($1)", [id]);
    expect((await db.query<{ schema_image: string }>("select schema_image from seo_post_schema where post_id = $1", [id])).rows[0].schema_image).toBe("auto");
    await db.query("update seo_post_schema set schema_image = 'none' where post_id = $1", [id]);
    await expect(db.query("update seo_post_schema set schema_image = 'sometimes' where post_id = $1", [id])).rejects.toThrow();
  }, 60_000);
});
