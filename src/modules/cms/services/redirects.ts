import "server-only";
import { SITE_URL } from "@/config/site";
import { checkSingleHop, matchRedirect, normalizePath, REDIRECT_CODES, type RedirectRuleLike } from "../core/redirect-rules";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";

/** Redirect rules, tombstones and the public redirect/410 map (spec §7.9, §12.3). */

const SITE_HOST = new URL(SITE_URL).host;

export interface RedirectRow extends RedirectRuleLike {
  id: string;
  priority: number;
  target_post_id: string | null;
  auto_created: boolean;
  hits: number;
  last_hit_at: string | null;
  notes: string | null;
  created_at: string;
}

export async function listRedirects(): Promise<RedirectRow[]> {
  return must(await db().from("seo_redirects").select("*").order("created_at", { ascending: false }).limit(2000), "load the redirects") as RedirectRow[];
}

async function allRules(): Promise<RedirectRow[]> {
  return must(await db().from("seo_redirects").select("*").eq("active", true), "load the redirects") as RedirectRow[];
}

export interface RedirectInput {
  id?: unknown;
  source_path?: unknown;
  target_url?: unknown;
  http_code?: unknown;
  notes?: unknown;
  match_type?: unknown;
  active?: unknown;
}

/** Create or update (upsert by source path). Refuses loops and chains. */
export async function saveRedirect(input: RedirectInput, actor: SeoUser | null, meta?: RequestMeta, opts: { auto?: boolean } = {}): Promise<RedirectRow> {
  const rawSource = typeof input.source_path === "string" ? input.source_path.trim() : "";
  if (!rawSource.startsWith("/")) throw new SeoError(422, "validation_error", "The source path must start with /.");
  const matchType = input.match_type === "regex" ? "regex" : "exact";
  const source = matchType === "regex" ? rawSource : normalizePath(rawSource);
  if (matchType === "regex") {
    try {
      new RegExp(source);
    } catch {
      throw new SeoError(422, "validation_error", "The source is not a valid regular expression.");
    }
  }
  const code = Number(input.http_code ?? 301);
  if (!(REDIRECT_CODES as readonly number[]).includes(code)) throw new SeoError(422, "validation_error", "Choose a valid HTTP status code.");
  const target = code === 410 || code === 451 ? null : typeof input.target_url === "string" ? input.target_url.trim() : "";
  if (target !== null) {
    if (!target) throw new SeoError(422, "validation_error", "Enter a target URL.");
    if (!target.startsWith("/") && !/^https?:\/\//i.test(target)) throw new SeoError(422, "validation_error", "The target must be a relative path or a full http(s) URL.");
    const check = checkSingleHop(source, target, await allRules(), SITE_HOST);
    if (!check.ok) throw new SeoError(422, check.kind === "loop" ? "redirect_loop" : "redirect_chain", check.message, check.finalUrl ? { finalUrl: check.finalUrl } : {});
  }
  const before = must(await db().from("seo_redirects").select("*").eq("source_path", source).maybeSingle(), "load the redirect") as RedirectRow | null;
  const row = {
    source_path: source,
    match_type: matchType,
    target_url: target,
    http_code: code,
    notes: typeof input.notes === "string" ? input.notes.slice(0, 500) : before?.notes ?? null,
    active: typeof input.active === "boolean" ? input.active : true,
    auto_created: opts.auto ?? before?.auto_created ?? false,
    created_by: actor?.id ?? null,
  };
  const saved = must(await db().from("seo_redirects").upsert(row, { onConflict: "source_path" }).select("*").single(), "save the redirect") as RedirectRow;
  clearRedirectCache();
  await logAudit({
    actorId: actor?.id ?? null,
    actorRole: actor?.roles.join(","),
    action: before ? "redirect.update" : "redirect.create",
    entityType: "redirect",
    entityId: saved.id,
    beforeState: before ?? undefined,
    afterState: row,
    meta,
  });
  return saved;
}

export async function deleteRedirect(id: string, actor: SeoUser, meta?: RequestMeta): Promise<void> {
  const before = mustFind(await db().from("seo_redirects").select("*").eq("id", id).maybeSingle(), "load the redirect", "redirect");
  must(await db().from("seo_redirects").delete().eq("id", id), "delete the redirect");
  clearRedirectCache();
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "redirect.delete", entityType: "redirect", entityId: id, beforeState: before, meta });
}

/** A live post owns its URL: remove any redirect sitting on it. */
export async function removeRedirectsFrom(path: string): Promise<void> {
  const { error } = await db().from("seo_redirects").delete().eq("source_path", normalizePath(path));
  if (error) console.error("[cms/redirects] remove failed:", error);
  clearRedirectCache();
}

/**
 * Published slug change (spec §9 update step 7): drop redirects sitting on the
 * new path, re-point redirects that targeted the old path, add old → new 301.
 */
export async function redirectOnSlugChange(oldPath: string, newPath: string, postId: string, actor: SeoUser | null): Promise<void> {
  const oldN = normalizePath(oldPath);
  await removeRedirectsFrom(newPath);
  const targets = [oldPath, oldN, `${SITE_URL}${oldPath}`, `${SITE_URL}${oldN}`];
  const { error } = await db().from("seo_redirects").update({ target_url: newPath, target_post_id: postId }).in("target_url", targets);
  if (error) console.error("[cms/redirects] re-point failed:", error);
  await saveRedirect(
    { source_path: oldN, target_url: newPath, http_code: 301, notes: "Automatic redirect created on slug change" },
    actor,
    undefined,
    { auto: true }
  );
}

/** Checks a 301 target for unpublish/trash: another live page, not itself, not redirecting. */
export async function assertValidRemovalTarget(target: string, ownPath: string): Promise<string> {
  const t = (target ?? "").trim();
  if (!t) throw new SeoError(422, "validation_error", "Redirect target is required when choosing a 301 redirect.");
  const internal = t.startsWith("/") ? normalizePath(t) : (() => {
    try {
      const u = new URL(t);
      return u.host.replace(/^www\./, "") === SITE_HOST.replace(/^www\./, "") ? normalizePath(u.pathname) : null;
    } catch {
      throw new SeoError(422, "validation_error", "The redirect target must be a relative path or a full URL.");
    }
  })();
  if (internal !== null) {
    if (internal === normalizePath(ownPath)) throw new SeoError(422, "validation_error", "A post cannot redirect to itself.");
    const slug = internal.replace(/^\/|\/$/g, "");
    const live = must(
      await db().from("seo_posts").select("id").eq("status", "published").or(`legacy_path.eq.${internal}/,slug.eq.${slug}`).limit(1),
      "check the redirect target"
    ) as unknown[];
    const isAppPage = internal === "/" || internal.startsWith("/tools") || internal.startsWith("/blog");
    if (!live.length && !isAppPage) throw new SeoError(422, "validation_error", "The redirect target must be a published page.");
    if (matchRedirect(await allRules(), internal)) {
      throw new SeoError(422, "validation_error", "The redirect target itself redirects. Point to the final URL to avoid a redirect chain.");
    }
  }
  return t;
}

// ── Public redirect / 410 map (used by the proxy once public routing is wired) ──
export interface RedirectMap {
  rules: RedirectRow[];
  gone: Set<string>;
  loadedAt: number;
}

let mapCache: RedirectMap | null = null;
let mapLoading: Promise<RedirectMap> | null = null;
const MAP_TTL = 60_000;

export function clearRedirectCache(): void {
  mapCache = null;
}

async function loadMap(): Promise<RedirectMap> {
  const [rules, tombs, removed, live] = await Promise.all([
    allRules(),
    db().from("seo_url_tombstones").select("path"),
    db().from("seo_posts").select("slug, legacy_path, status, unpublish_behavior").or("status.eq.trashed,and(status.eq.unpublished,unpublish_behavior.eq.410)"),
    db().from("seo_posts").select("slug").neq("status", "trashed"),
  ]);
  const liveSlugs = new Set(((live.data ?? []) as { slug: string }[]).map((r) => r.slug));
  const gone = new Set<string>();
  for (const t of (tombs.data ?? []) as { path: string }[]) gone.add(normalizePath(t.path));
  for (const p of (removed.data ?? []) as { slug: string; legacy_path: string | null; status: string }[]) {
    // A trashed post whose slug is now used by a live post is not "gone" (spec §22 trap 4).
    if (p.status === "trashed" && liveSlugs.has(p.slug)) continue;
    gone.add(normalizePath(p.legacy_path ?? `/${p.slug}/`));
  }
  return { rules, gone, loadedAt: Date.now() };
}

/** Stale-while-revalidate: a stale map is returned at once and refreshed in the background. */
export async function getRedirectMap(): Promise<RedirectMap | null> {
  try {
    if (mapCache && Date.now() - mapCache.loadedAt < MAP_TTL) return mapCache;
    if (mapCache) {
      if (!mapLoading) mapLoading = loadMap().then((m) => (mapCache = m)).finally(() => (mapLoading = null));
      return mapCache;
    }
    mapLoading ??= loadMap().finally(() => (mapLoading = null));
    mapCache = await mapLoading;
    return mapCache;
  } catch (err) {
    console.error("[cms/redirects] map load failed (falling through):", err);
    return null; // database errors fall through to the normal page
  }
}

export type PublicRouting =
  | { action: "redirect"; status: number; location: string; ruleId: string }
  | { action: "gone" }
  | { action: "unavailable" }
  | { action: "lowercase"; location: string }
  | null;

/** Decides what a public path should answer (spec §12.3 step 3). */
export function routePublicPath(map: RedirectMap, pathname: string, search = ""): PublicRouting {
  if (/[A-Z]/.test(pathname) && !/\.[a-z0-9]+$/i.test(pathname)) return { action: "lowercase", location: pathname.toLowerCase() + search };
  const rule = matchRedirect(map.rules, pathname);
  if (rule) {
    if (rule.http_code === 410) return { action: "gone" };
    if (rule.http_code === 451) return { action: "unavailable" };
    const loc = rule.target_url ?? "/";
    return { action: "redirect", status: rule.http_code, location: loc + (search && !loc.includes("?") ? search : ""), ruleId: rule.id };
  }
  if (map.gone.has(normalizePath(pathname))) return { action: "gone" };
  return null;
}
