import "server-only";
import { ensureRequiredRules, lineDiff, validateRobots } from "../core/robots-rules";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";
import { clearSettingsCache, getSettingValue } from "./settings";

/** Versioned robots.txt (spec §7.10, §12.2) and llms.txt settings. */

export const FALLBACK_ROBOTS = "User-agent: *\nDisallow: /admin/\nDisallow: /seo-admin/\nDisallow: /api/\n";
let cache: { content: string; at: number } | null = null;

export async function getActiveRobots(): Promise<string> {
  if (cache && Date.now() - cache.at < 60_000) return cache.content;
  const { data, error } = await db().from("seo_robots_txt_versions").select("content").eq("active", true).maybeSingle();
  if (error || !data) return cache?.content ?? FALLBACK_ROBOTS;
  cache = { content: (data as { content: string }).content, at: Date.now() };
  return cache.content;
}

export async function listRobotsVersions() {
  const rows = must(
    await db().from("seo_robots_txt_versions").select("id, content, created_at, active, note, seo_users(email, name)").order("created_at", { ascending: false }).limit(50),
    "load the robots.txt versions"
  ) as unknown as { id: string; content: string; created_at: string; active: boolean; note: string | null; seo_users: { email: string; name: string } | null }[];
  return rows.map((r) => ({ ...r, user: r.seo_users?.name || r.seo_users?.email || "System" }));
}

async function noindexPaths(): Promise<string[]> {
  const { data } = await db().from("seo_post_list").select("slug, legacy_path").eq("status", "published").eq("robots_index", false).limit(500);
  return ((data ?? []) as { slug: string; legacy_path: string | null }[]).map((r) => r.legacy_path ?? `/${r.slug}/`);
}

export async function reviewRobots(content: string) {
  if (typeof content !== "string") throw new SeoError(422, "validation_error", "Enter the robots.txt content.");
  const final = ensureRequiredRules(content);
  const validation = validateRobots(final, { noindexPaths: await noindexPaths() });
  return { validation, diff: lineDiff(await getActiveRobots(), final), final };
}

export async function saveRobots(content: string, note: string, confirm: string, actor: SeoUser, meta?: RequestMeta) {
  const { validation, final } = await reviewRobots(content);
  if (validation.errors.length) throw new SeoError(422, "validation_error", validation.errors[0], { validation });
  if (validation.dangers.length && confirm !== "CONFIRM") {
    throw new SeoError(409, "needs_confirmation", "This robots.txt contains dangerous rules. Type CONFIRM to publish it.", { needsConfirmation: true, validation });
  }
  const before = await getActiveRobots();
  must(await db().from("seo_robots_txt_versions").update({ active: false }).eq("active", true), "save robots.txt");
  const row = must(await db().from("seo_robots_txt_versions").insert({ content: final, note: note?.slice(0, 300) || null, created_by: actor.id, active: true }).select("id").single(), "save robots.txt") as { id: string };
  cache = null;
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "robots.edit", entityType: "robots_txt", entityId: row.id, beforeState: { content: before }, afterState: { content: final, note }, meta });
  return { id: row.id, content: final };
}

export async function rollbackRobots(versionId: string, confirm: string, actor: SeoUser, meta?: RequestMeta) {
  if (confirm !== "CONFIRM") throw new SeoError(409, "needs_confirmation", "Type CONFIRM to restore this version.", { needsConfirmation: true });
  const v = mustFind(await db().from("seo_robots_txt_versions").select("id, content").eq("id", versionId).maybeSingle(), "load the version", "version") as { id: string; content: string };
  const before = await getActiveRobots();
  must(await db().from("seo_robots_txt_versions").update({ active: false }).eq("active", true), "restore robots.txt");
  must(await db().from("seo_robots_txt_versions").update({ active: true }).eq("id", versionId), "restore robots.txt");
  cache = null;
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "robots.rollback", entityType: "robots_txt", entityId: versionId, beforeState: { content: before }, afterState: { content: v.content }, meta });
  return { id: versionId, content: v.content };
}

// ── llms.txt ─────────────────────────────────────────────────────────────────
export interface LlmsSettings {
  enabled: boolean;
  content: string;
  gscGenerativeSetting: "not_recorded" | "include" | "exclude";
  recordedAt: string | null;
}

export async function getLlmsSettings(): Promise<LlmsSettings> {
  const raw = ((await getSettingValue("llms")) ?? {}) as Partial<LlmsSettings>;
  return {
    enabled: !!raw.enabled,
    content: typeof raw.content === "string" ? raw.content : "",
    gscGenerativeSetting: raw.gscGenerativeSetting === "include" || raw.gscGenerativeSetting === "exclude" ? raw.gscGenerativeSetting : "not_recorded",
    recordedAt: typeof raw.recordedAt === "string" ? raw.recordedAt : null,
  };
}

export async function saveLlmsSettings(input: Partial<LlmsSettings>, actor: SeoUser, meta?: RequestMeta) {
  const before = await getLlmsSettings();
  const setting = input.gscGenerativeSetting === "include" || input.gscGenerativeSetting === "exclude" ? input.gscGenerativeSetting : "not_recorded";
  const next: LlmsSettings = {
    enabled: !!input.enabled,
    content: typeof input.content === "string" ? input.content.slice(0, 200_000) : before.content,
    gscGenerativeSetting: setting,
    recordedAt: setting !== before.gscGenerativeSetting ? (setting === "not_recorded" ? null : new Date().toISOString()) : before.recordedAt,
  };
  must(await db().from("seo_settings").upsert({ key: "llms", value: next, updated_by: actor.id, updated_at: new Date().toISOString() }), "save the llms.txt settings");
  await db().from("seo_settings_history").insert({ key: "llms", value: next, changed_by: actor.id });
  clearSettingsCache();
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "settings.llms_update", entityType: "settings", entityId: "llms", beforeState: before, afterState: next, meta });
  return next;
}
