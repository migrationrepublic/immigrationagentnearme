/**
 * One-off (owner's decision 2026-12-06).
 *
 * WordPress had blog post 3477 and Elementor page 3582 on /subclass-403-visa-australia/;
 * Google sees the page. The CMS serves the page, so the blog post moves to the CMS
 * Trash (restorable; nothing is deleted). Same update as trashPost() but without its
 * side effects (Next.js revalidation, Search Console sitemap resubmission): nothing
 * is sent to search engines during the migration.
 *
 *   pnpm tsx --conditions=react-server scripts/cms/trash-403-blog-post.mts [--apply]
 */
import { readFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const APPLY = process.argv.includes("--apply");
const { db } = await import("../../src/modules/cms/services/db");

const row = (await db().from("seo_posts").select("id, title, status, version, legacy_path, post_type").eq("wp_id", 3477).maybeSingle()).data as { id: string; title: string; status: string; version: number; legacy_path: string; post_type: string } | null;
if (!row) throw new Error("Blog post 3477 is not in the CMS.");
console.log(`${row.post_type} "${row.title}" ${row.legacy_path} — ${row.status}`);
// legacy_path is unique even in the Trash: release the URL for page 3582 (the value is kept in the audit log).
if (row.status === "trashed") {
  if (row.legacy_path && APPLY) {
    const { error } = await db().from("seo_posts").update({ legacy_path: null }).eq("id", row.id);
    if (error) throw new Error(error.message);
    await db().from("seo_audit_logs").insert({ action: "post.update", entity_type: "post", entity_id: row.id, before: { legacy_path: row.legacy_path }, after: { legacy_path: null, reason: "URL released for WordPress page 3582 (owner's decision 2026-12-06)" } });
    console.log(`Released ${row.legacy_path}.`);
  }
  process.exit(0);
}
if (!APPLY) {
  console.log("Dry run. Re-run with --apply to move it to the Trash.");
  process.exit(0);
}
const admin = ((await db().from("seo_user_roles").select("user_id").eq("role_id", "super_admin").limit(1)).data ?? [])[0] as { user_id: string } | undefined;
const now = new Date().toISOString();
const { error } = await db().from("seo_posts").update({ status: "trashed", prior_status: row.status, trashed_at: now, trashed_by: admin?.user_id ?? null, version: row.version + 1 }).eq("id", row.id).eq("version", row.version);
if (error) throw new Error(error.message);
await db().from("seo_edit_locks").delete().eq("post_id", row.id);
const { error: auditError } = await db().from("seo_audit_logs").insert({
  actor_id: admin?.user_id ?? null,
  action: "post.trash",
  entity_type: "post",
  entity_id: row.id,
  before: { status: row.status },
  after: { status: "trashed", reason: "WordPress migration: /subclass-403-visa-australia/ is served by page 3582 (owner's decision 2026-12-06)" },
});
if (auditError) console.log(`(audit log not written: ${auditError.message})`);
console.log("Moved to the Trash.");
process.exit(0);
