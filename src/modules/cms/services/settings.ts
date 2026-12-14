import "server-only";
import {
  effectiveDescription,
  effectiveTitle,
  normalizeSettings,
  validateSettings,
  type GeneralSettings,
} from "../core/settings";
import { db, must } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import { textHash } from "./crypto";
import type { SeoUser } from "./auth";

/**
 * Settings store (spec §7.13, §18): cached 30 s, lenient on read, strict on
 * save, versioned in seo_settings_history, audited.
 */

const CACHE_MS = 30_000;
const cache = new Map<string, { value: unknown; at: number }>();

export function clearSettingsCache(): void {
  cache.clear();
}

export async function getSettingValue(key: string): Promise<unknown> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const { data, error } = await db().from("seo_settings").select("value").eq("key", key).maybeSingle();
  if (error) {
    // Never take the site down over settings: log and fall back to defaults.
    console.error(`[cms/settings] read failed for "${key}":`, error);
    return null;
  }
  const value = (data as { value: unknown } | null)?.value ?? null;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function getGeneralSettings(): Promise<GeneralSettings> {
  return normalizeSettings(await getSettingValue("general"));
}

export interface SettingsHistoryEntry {
  id: number;
  changed_at: string;
  changed_by_email: string | null;
}

export async function getSettingsHistory(key: string, limit = 20): Promise<SettingsHistoryEntry[]> {
  const rows = must(
    await db()
      .from("seo_settings_history")
      .select("id, changed_at, changed_by, seo_users(email)")
      .eq("key", key)
      .order("changed_at", { ascending: false })
      .limit(limit),
    "load the settings history"
  ) as unknown as { id: number; changed_at: string; seo_users: { email: string } | null }[];
  return rows.map((r) => ({ id: r.id, changed_at: r.changed_at, changed_by_email: r.seo_users?.email ?? null }));
}

// ── Impact of template changes on published/scheduled posts ─────────────────
interface AffectedRow {
  post_id: string;
  seo_title_raw: string | null;
  meta_description_raw: string | null;
  seo_title_effective: string | null;
  meta_description_effective: string | null;
  seo_posts: { title: string; status: string } | null;
}

export interface SettingsImpact {
  titles: number;
  descriptions: number;
  examples: { post_id: string; before: string; after: string }[];
}

async function templateDrivenRows(): Promise<AffectedRow[]> {
  const rows = must(
    await db()
      .from("seo_post_seo")
      .select(
        "post_id, seo_title_raw, meta_description_raw, seo_title_effective, meta_description_effective, seo_posts!inner(title, status)"
      )
      .in("seo_posts.status", ["published", "scheduled"])
      .or("seo_title_raw.is.null,seo_title_raw.eq.,meta_description_raw.is.null,meta_description_raw.eq."),
    "check which posts the change affects"
  ) as unknown as AffectedRow[];
  return rows;
}

export function computeImpact(rows: AffectedRow[], before: GeneralSettings, after: GeneralSettings) {
  const changes: { post_id: string; title?: string; description?: string }[] = [];
  const impact: SettingsImpact = { titles: 0, descriptions: 0, examples: [] };
  for (const row of rows) {
    const postTitle = row.seo_posts?.title ?? "";
    const change: { post_id: string; title?: string; description?: string } = { post_id: row.post_id };
    if (!(row.seo_title_raw ?? "").trim()) {
      const oldT = effectiveTitle(null, postTitle, before);
      const newT = effectiveTitle(null, postTitle, after);
      if (oldT !== newT) {
        impact.titles++;
        change.title = newT;
        if (impact.examples.length < 5) impact.examples.push({ post_id: row.post_id, before: oldT, after: newT });
      }
    }
    if (!(row.meta_description_raw ?? "").trim()) {
      const oldD = effectiveDescription(null, postTitle, before);
      const newD = effectiveDescription(null, postTitle, after);
      if (oldD !== newD) {
        impact.descriptions++;
        change.description = newD;
      }
    }
    if (change.title !== undefined || change.description !== undefined) changes.push(change);
  }
  return { impact, changes };
}

/**
 * Saves the "general" SEO settings.
 * If the change alters template-driven titles/descriptions of published or
 * scheduled posts and `confirm` is false → 409 with the impact. Manual values
 * are never changed (spec principle 2).
 */
export async function saveGeneralSettings(
  input: unknown,
  opts: { confirm: boolean; actor: SeoUser; meta?: RequestMeta }
): Promise<{ settings: GeneralSettings; impact: SettingsImpact }> {
  const result = validateSettings(input);
  if (!result.ok) {
    throw new SeoError(422, "validation_error", result.errors[0], { errors: result.errors });
  }
  const next = result.value;
  const before = await getGeneralSettings();

  const templateChanged =
    before.titleTemplate !== next.titleTemplate ||
    before.titleSeparator !== next.titleSeparator ||
    before.siteName !== next.siteName ||
    before.descriptionTemplate !== next.descriptionTemplate;

  let impact: SettingsImpact = { titles: 0, descriptions: 0, examples: [] };
  let changes: { post_id: string; title?: string; description?: string }[] = [];
  if (templateChanged) {
    ({ impact, changes } = computeImpact(await templateDrivenRows(), before, next));
    if ((impact.titles > 0 || impact.descriptions > 0) && !opts.confirm) {
      throw new SeoError(
        409,
        "needs_confirmation",
        `This will change the title of ${impact.titles} post(s) that do not have their own SEO title.`,
        { needsConfirmation: true, impact }
      );
    }
  }

  must(
    await db()
      .from("seo_settings")
      .upsert({ key: "general", value: next, updated_by: opts.actor.id, updated_at: new Date().toISOString() }),
    "save the settings"
  );
  must(
    await db().from("seo_settings_history").insert({ key: "general", value: next, changed_by: opts.actor.id }),
    "save the settings history"
  );

  // Keep stored effective values (used for duplicate detection) in step.
  for (const c of changes) {
    const patch: Record<string, string> = {};
    if (c.title !== undefined) {
      patch.seo_title_effective = c.title;
      patch.seo_title_hash = textHash(c.title);
    }
    if (c.description !== undefined) {
      patch.meta_description_effective = c.description;
      patch.meta_description_hash = c.description ? textHash(c.description) : "";
    }
    const { error } = await db().from("seo_post_seo").update(patch).eq("post_id", c.post_id);
    if (error) console.error("[cms/settings] effective value update failed:", c.post_id, error);
  }

  clearSettingsCache();
  await logAudit({
    actorId: opts.actor.id,
    actorRole: opts.actor.roles.join(","),
    action: "settings.seo_update",
    entityType: "settings",
    entityId: "general",
    beforeState: before,
    afterState: next,
    meta: opts.meta,
  });
  return { settings: next, impact };
}
