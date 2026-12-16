/**
 * One-off content fix (owner's request 2026-12-14).
 *
 * The WordPress Success Stories page (/successstories/) has one broken relative
 * link, href="story4.html", on the "Work and Holiday (Subclass 462)" card. It
 * resolves to /successstories/story4.html, a 404 on WordPress too. It now points
 * to that story's page, written like the page's other story links (absolute
 * WordPress URL, served on SITE_URL by localizeSiteLinks).
 *
 * Writes a backup to migration/wordpress/backups/ and an audit log entry.
 *
 *   pnpm tsx --conditions=react-server scripts/cms/fix-success-story-link.mts [--apply]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const APPLY = process.argv.includes("--apply");
const { db } = await import("../../src/modules/cms/services/db");

const PATH = "/successstories/";
const FROM = 'href="story4.html"';
const TO = 'href="https://migrationrepublic.com.au/work-and-holiday-subclass-462-visa-granted-australia-visa-success-story/"';

type Row = { id: string; title: string; version: number; body_json: unknown; body_html: string | null };
const row = (await db().from("seo_posts").select("id, title, version, body_json, body_html").eq("legacy_path", PATH).eq("status", "published").maybeSingle()).data as Row | null;
if (!row) throw new Error(`No published page at ${PATH}.`);

let count = 0;
const fix = (s: string) => {
  const parts = s.split(FROM);
  count += parts.length - 1;
  return parts.join(TO);
};
const walk = (v: unknown): unknown =>
  typeof v === "string" ? fix(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v;
const body_json = walk(row.body_json);
const body_html = row.body_html == null ? null : fix(row.body_html);

console.log(`"${row.title}" ${PATH}: ${count} link(s) to fix.`);
if (!count) process.exit(0);
if (!APPLY) {
  console.log("Dry run. Re-run with --apply to save.");
  process.exit(0);
}

mkdirSync("migration/wordpress/backups", { recursive: true });
const backup = `migration/wordpress/backups/success-story-link-${Date.now()}.json`;
writeFileSync(backup, JSON.stringify({ id: row.id, path: PATH, body_json: row.body_json, body_html: row.body_html }));

const { error } = await db().from("seo_posts").update({ body_json, body_html, version: row.version + 1 }).eq("id", row.id).eq("version", row.version);
if (error) throw new Error(error.message);
const { error: auditError } = await db().from("seo_audit_logs").insert({
  action: "post.update",
  entity_type: "post",
  entity_id: row.id,
  before: { link: FROM },
  after: { link: TO, reason: "Broken WordPress link /successstories/story4.html (404) fixed (owner's request 2026-12-14)" },
});
if (auditError) console.log(`(audit log not written: ${auditError.message})`);
console.log(`Saved. Backup: ${backup}`);
process.exit(0);
