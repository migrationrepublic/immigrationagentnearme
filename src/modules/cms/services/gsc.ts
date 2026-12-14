import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { env } from "@/config/env";
import { SITE_URL } from "@/config/site";
import { db, must } from "./db";
import { SeoError } from "./errors";
import { decryptJson, encryptJson } from "./crypto";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";
import { getSettingValue, clearSettingsCache } from "./settings";

/** Google Search Console integration (spec §7.12, §14). */

export const SCOPE_FULL = "https://www.googleapis.com/auth/webmasters";
export const SCOPE_READONLY = "https://www.googleapis.com/auth/webmasters.readonly";
export const OAUTH_COOKIE = "seo_gsc_oauth";
export const OAUTH_PATH = "/api/v1/integrations/gsc/oauth";
const CRED_ID = "gsc";

interface GscTokens {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  scope: string;
  email: string | null;
}

export const isConfigured = () => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SEO_ENCRYPTION_KEY);

function plainGoogleError(status: number, body: string): string {
  if (status === 401) return "Google rejected the stored access. Reconnect Search Console.";
  if (status === 403) return /quota/i.test(body) ? "The Search Console API quota is used up. Try again later." : "This Google account does not have permission for this property.";
  if (status === 404) return "Google could not find this property or sitemap.";
  if (status === 429) return "Google is rate limiting requests. Try again in a few minutes.";
  return "Google Search Console did not respond as expected. Try again later.";
}

function redirectUri(origin: string) {
  return `${origin}${OAUTH_PATH}/callback`;
}

/** Builds the Google authorization URL and the encrypted state cookie (PKCE + state, 10 minutes). */
export function oauthStart(origin: string, access: "full" | "readonly") {
  if (!isConfigured()) throw new SeoError(422, "not_configured", "Search Console is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and SEO_ENCRYPTION_KEY, then redeploy.");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const state = randomBytes(24).toString("base64url");
  const scope = access === "full" ? SCOPE_FULL : SCOPE_READONLY;
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: `openid email ${scope}`,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    cookie: encryptJson({ verifier, state, scope, exp: Date.now() + 600_000 }),
  };
}

export async function oauthCallback(origin: string, code: string, state: string, cookie: string | undefined, actor: SeoUser, meta?: RequestMeta) {
  if (!cookie) throw new SeoError(400, "oauth_state", "The connection request expired. Start again.");
  let saved: { verifier: string; state: string; scope: string; exp: number };
  try {
    saved = decryptJson(cookie);
  } catch {
    throw new SeoError(400, "oauth_state", "The connection request expired. Start again.");
  }
  if (saved.exp < Date.now() || saved.state !== state) throw new SeoError(400, "oauth_state", "The connection request expired. Start again.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
      code_verifier: saved.verifier,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.refresh_token) throw new SeoError(400, "oauth_failed", "Google did not grant access. Try connecting again.");
  let email: string | null = null;
  try {
    const payload = JSON.parse(Buffer.from(String(body.id_token).split(".")[1], "base64url").toString("utf8"));
    email = payload.email ?? null;
  } catch {
    email = null;
  }
  const tokens: GscTokens = { access_token: body.access_token, refresh_token: body.refresh_token, expires_at: Date.now() + (body.expires_in ?? 3600) * 1000, scope: body.scope ?? saved.scope, email };
  must(
    await db().from("seo_integration_credentials").upsert({ id: CRED_ID, provider: "google_search_console", encrypted_payload: encryptJson(tokens), scopes: tokens.scope, status: "active", created_by: actor.id, rotated_at: new Date().toISOString() }),
    "save the Search Console connection"
  );
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "integration.gsc_connect", entityType: "integration", entityId: CRED_ID, afterState: { email, scope: tokens.scope }, meta });
}

async function loadTokens(): Promise<GscTokens | null> {
  const { data } = await db().from("seo_integration_credentials").select("encrypted_payload, status").eq("id", CRED_ID).maybeSingle();
  if (!data) return null;
  try {
    return decryptJson<GscTokens>((data as { encrypted_payload: string }).encrypted_payload);
  } catch {
    return null;
  }
}

async function accessToken(): Promise<{ token: string; tokens: GscTokens }> {
  const tokens = await loadTokens();
  if (!tokens) throw new SeoError(422, "not_connected", "Search Console is not connected.");
  if (tokens.expires_at > Date.now() + 60_000) return { token: tokens.access_token, tokens };
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, refresh_token: tokens.refresh_token, grant_type: "refresh_token" }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    await db().from("seo_integration_credentials").update({ status: "expired" }).eq("id", CRED_ID);
    throw new SeoError(401, "gsc_expired", "Search Console access expired. Reconnect.");
  }
  const next = { ...tokens, access_token: body.access_token, expires_at: Date.now() + (body.expires_in ?? 3600) * 1000 };
  await db().from("seo_integration_credentials").update({ encrypted_payload: encryptJson(next), last_used_at: new Date().toISOString(), status: "active" }).eq("id", CRED_ID);
  return { token: next.access_token, tokens: next };
}

async function google<T>(url: string, init: RequestInit = {}): Promise<T> {
  const { token } = await accessToken();
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}`, "content-type": "application/json" }, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  if (!res.ok) throw new SeoError(res.status === 401 ? 401 : 502, "gsc_error", plainGoogleError(res.status, text));
  return (text ? JSON.parse(text) : {}) as T;
}

interface GscSettings {
  siteUrl?: string;
  lastSitemapSubmitAt?: number;
}
async function gscSettings(): Promise<GscSettings> {
  return ((await getSettingValue("gsc")) as GscSettings) ?? {};
}
async function saveGscSettings(v: GscSettings) {
  await db().from("seo_settings").upsert({ key: "gsc", value: v, updated_at: new Date().toISOString() });
  clearSettingsCache();
}

export async function gscStatus() {
  const configured = isConfigured();
  const tokens = configured ? await loadTokens() : null;
  const { data } = await db().from("seo_integration_credentials").select("status").eq("id", CRED_ID).maybeSingle();
  const s = await gscSettings();
  return {
    configured,
    connected: !!tokens,
    expired: (data as { status?: string } | null)?.status === "expired",
    email: tokens?.email ?? null,
    access: tokens ? (tokens.scope.includes(SCOPE_READONLY) && !tokens.scope.split(" ").includes(SCOPE_FULL) ? "readonly" : "full") : null,
    siteUrl: s.siteUrl ?? null,
    redirectUri: `${SITE_URL}${OAUTH_PATH}/callback`,
  };
}

const coversSite = (siteUrl: string) => {
  const host = new URL(SITE_URL).host.replace(/^www\./, "");
  if (siteUrl.startsWith("sc-domain:")) return host === siteUrl.slice(10) || host.endsWith(`.${siteUrl.slice(10)}`);
  try {
    return new URL(siteUrl).host.replace(/^www\./, "") === host;
  } catch {
    return false;
  }
};

export async function listProperties() {
  const data = await google<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>("https://www.googleapis.com/webmasters/v3/sites");
  return (data.siteEntry ?? []).map((s) => ({ ...s, coversSite: coversSite(s.siteUrl) }));
}

export async function selectProperty(siteUrl: string, actor: SeoUser, meta?: RequestMeta) {
  const props = await listProperties();
  if (!props.some((p) => p.siteUrl === siteUrl)) throw new SeoError(422, "validation_error", "Choose one of your Search Console properties.");
  await saveGscSettings({ ...(await gscSettings()), siteUrl });
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "integration.gsc_property", entityType: "integration", entityId: CRED_ID, afterState: { siteUrl }, meta });
}

export async function disconnect(actor: SeoUser, meta?: RequestMeta) {
  await db().from("seo_integration_credentials").delete().eq("id", CRED_ID);
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "integration.gsc_disconnect", entityType: "integration", entityId: CRED_ID, meta });
}

const sitemapUrl = () => `${SITE_URL}/sitemap_index.xml`;

export async function submitSitemap(force = false): Promise<{ submitted: boolean; message: string }> {
  const status = await gscStatus();
  if (!status.connected || status.access !== "full") return { submitted: false, message: "Connect Search Console with full access to submit sitemaps." };
  const s = await gscSettings();
  if (!s.siteUrl) return { submitted: false, message: "Choose a Search Console property first." };
  if (!force && s.lastSitemapSubmitAt && Date.now() - s.lastSitemapSubmitAt < 600_000) return { submitted: false, message: "The sitemap was submitted less than 10 minutes ago." };
  await google(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(s.siteUrl)}/sitemaps/${encodeURIComponent(sitemapUrl())}`, { method: "PUT" });
  await saveGscSettings({ ...s, lastSitemapSubmitAt: Date.now() });
  await db().from("seo_indexing_submissions").insert({ url: sitemapUrl(), channel: "gsc_sitemap", action: "submit", triggered_by: "event", status: "submitted", response_code: 200, completed_at: new Date().toISOString() });
  return { submitted: true, message: "Sitemap submitted to Search Console." };
}

export async function resubmitSitemapBestEffort(): Promise<void> {
  if (!isConfigured()) return;
  try {
    await submitSitemap(false);
  } catch (err) {
    console.error("[cms/gsc] sitemap resubmit failed:", err);
  }
}

export async function sitemapStatus() {
  const s = await gscSettings();
  if (!s.siteUrl) throw new SeoError(422, "validation_error", "Choose a Search Console property first.");
  const data = await google<Record<string, unknown>>(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(s.siteUrl)}/sitemaps/${encodeURIComponent(sitemapUrl())}`);
  return { lastDownloaded: data.lastDownloaded ?? null, errors: Number(data.errors ?? 0), warnings: Number(data.warnings ?? 0), isPending: !!data.isPending };
}

/** URL Inspection for one post; "Indexed" only on verdict PASS. */
export async function inspectPost(postId: string, url: string) {
  const s = await gscSettings();
  if (!s.siteUrl) throw new SeoError(422, "validation_error", "Choose a Search Console property first.");
  const data = await google<{ inspectionResult?: { inspectionResultLink?: string; indexStatusResult?: Record<string, unknown>; richResultsResult?: unknown } }>(
    "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
    { method: "POST", body: JSON.stringify({ inspectionUrl: url, siteUrl: s.siteUrl }) }
  );
  const r = data.inspectionResult?.indexStatusResult ?? {};
  const row = {
    post_id: postId,
    url,
    verdict: (r.verdict as string) ?? null,
    coverage_state: (r.coverageState as string) ?? null,
    indexing_state: (r.indexingState as string) ?? null,
    robots_txt_state: (r.robotsTxtState as string) ?? null,
    page_fetch_state: (r.pageFetchState as string) ?? null,
    last_crawl_time: (r.lastCrawlTime as string) ?? null,
    google_canonical: (r.googleCanonical as string) ?? null,
    user_canonical: (r.userCanonical as string) ?? null,
    rich_results: (data.inspectionResult?.richResultsResult as object) ?? null,
    inspection_link: data.inspectionResult?.inspectionResultLink ?? null,
    raw: data,
  };
  must(await db().from("seo_index_inspections").insert(row), "store the inspection");
  return row;
}

/** Search Analytics, page × date, last 30 days. */
export async function syncSearchAnalytics(): Promise<number> {
  const s = await gscSettings();
  if (!s.siteUrl) return 0;
  const end = new Date();
  const start = new Date(Date.now() - 30 * 86400000);
  const data = await google<{ rows?: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[] }>(
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(s.siteUrl)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10), dimensions: ["page", "date"], rowLimit: 25000 }) }
  );
  const posts = (await db().from("seo_posts").select("id, slug, legacy_path").eq("status", "published")).data as { id: string; slug: string; legacy_path: string | null }[] | null;
  const byUrl = new Map((posts ?? []).map((p) => [SITE_URL + (p.legacy_path ?? `/${p.slug}/`), p.id]));
  const rows = (data.rows ?? [])
    .map((r) => ({ post_id: byUrl.get(r.keys[0]), date: r.keys[1], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
    .filter((r): r is typeof r & { post_id: string } => !!r.post_id);
  for (let i = 0; i < rows.length; i += 500) await db().from("seo_search_performance_daily").upsert(rows.slice(i, i + 500), { onConflict: "post_id,date" });
  return rows.length;
}

/** Cron budget: never inspected → changed recently → older than 30 days. */
export async function runInspectionCadence(budget = 40): Promise<number> {
  const status = await gscStatus();
  if (!status.connected || !status.siteUrl) return 0;
  const posts = ((await db().from("seo_posts").select("id, slug, legacy_path, modified_at").eq("status", "published").order("modified_at", { ascending: false }).limit(1000)).data ?? []) as {
    id: string;
    slug: string;
    legacy_path: string | null;
    modified_at: string | null;
  }[];
  const last = ((await db().from("seo_index_inspections").select("post_id, inspected_at").order("inspected_at", { ascending: false }).limit(5000)).data ?? []) as { post_id: string; inspected_at: string }[];
  const lastBy = new Map<string, number>();
  for (const l of last) if (!lastBy.has(l.post_id)) lastBy.set(l.post_id, Date.parse(l.inspected_at));
  const now = Date.now();
  const due = posts.filter((p) => {
    const li = lastBy.get(p.id);
    if (!li) return true;
    const changed = p.modified_at ? Date.parse(p.modified_at) : 0;
    if (now - changed < 14 * 86400000 && now - li > 20 * 3600000) return true;
    return now - li > 30 * 86400000;
  });
  let n = 0;
  for (const p of due.slice(0, budget)) {
    try {
      await inspectPost(p.id, SITE_URL + (p.legacy_path ?? `/${p.slug}/`));
      n++;
    } catch (err) {
      if (err instanceof SeoError && /quota|rate/i.test(err.message)) break;
      console.error("[cms/gsc] inspection failed:", p.id, err);
    }
  }
  return n;
}
