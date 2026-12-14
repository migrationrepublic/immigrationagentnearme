import "server-only";
import { randomBytes } from "node:crypto";
import { SITE_URL } from "@/config/site";
import { db, must } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";
import { clearSettingsCache, getSettingValue } from "./settings";
import { loadPost, rowToPayload } from "./post-data";
import { postCanonical } from "./seo-head";
import { pathOf } from "./posts";
import { submitSitemap } from "./gsc";

/** IndexNow, "Request indexing", submission history and the status ladder (spec §14). */

interface IndexingSettings {
  indexnowEnabled: boolean;
  indexnowKey?: string;
}

export async function getIndexingSettings(): Promise<Required<IndexingSettings>> {
  const raw = ((await getSettingValue("indexing")) as IndexingSettings | null) ?? { indexnowEnabled: false };
  if (raw.indexnowKey && /^[a-f0-9]{32}$/.test(raw.indexnowKey)) return { indexnowEnabled: !!raw.indexnowEnabled, indexnowKey: raw.indexnowKey };
  const key = randomBytes(16).toString("hex");
  const next = { indexnowEnabled: !!raw.indexnowEnabled, indexnowKey: key };
  await db().from("seo_settings").upsert({ key: "indexing", value: next, updated_at: new Date().toISOString() });
  clearSettingsCache();
  return next;
}

export async function setIndexNowEnabled(enabled: boolean, actor: SeoUser, meta?: RequestMeta) {
  const current = await getIndexingSettings();
  const next = { ...current, indexnowEnabled: enabled };
  must(await db().from("seo_settings").upsert({ key: "indexing", value: next, updated_by: actor.id, updated_at: new Date().toISOString() }), "save the IndexNow setting");
  clearSettingsCache();
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "integration.indexnow_toggle", entityType: "integration", entityId: "indexnow", beforeState: { enabled: current.indexnowEnabled }, afterState: { enabled }, meta });
  return { ...next, keyUrl: `${SITE_URL}/${next.indexnowKey}.txt` };
}

export async function submitToIndexNow(urls: string[], opts: { triggeredBy: "user" | "event" | "retry"; userId?: string | null; postId?: string | null; submissionId?: number }) {
  const s = await getIndexingSettings();
  const host = new URL(SITE_URL).host;
  let status: "submitted" | "accepted" | "failed" = "failed";
  let code: number | null = null;
  let excerpt = "";
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key: s.indexnowKey, keyLocation: `${SITE_URL}/${s.indexnowKey}.txt`, urlList: urls }),
      signal: AbortSignal.timeout(10_000),
    });
    code = res.status;
    excerpt = (await res.text()).slice(0, 300);
    status = res.status === 200 ? "accepted" : res.status === 202 ? "submitted" : "failed";
  } catch (err) {
    excerpt = (err as Error).message.slice(0, 300);
  }
  const now = new Date().toISOString();
  const row = {
    post_id: opts.postId ?? null,
    url: urls[0],
    channel: "indexnow",
    action: "submit",
    triggered_by: opts.triggeredBy,
    user_id: opts.userId ?? null,
    response_code: code,
    response_excerpt: excerpt,
    status,
    completed_at: status === "failed" ? null : now,
    next_retry_at: status === "failed" ? new Date(Date.now() + 30 * 60_000).toISOString() : null,
  };
  if (opts.submissionId) {
    const { data } = await db().from("seo_indexing_submissions").select("attempts").eq("id", opts.submissionId).maybeSingle();
    await db().from("seo_indexing_submissions").update({ ...row, attempts: ((data as { attempts: number } | null)?.attempts ?? 0) + 1 }).eq("id", opts.submissionId);
  } else await db().from("seo_indexing_submissions").insert({ ...row, attempts: 1 });
  return { status, code };
}

export async function retryFailedIndexNow(limit = 20): Promise<number> {
  const { data } = await db()
    .from("seo_indexing_submissions")
    .select("id, url, post_id, attempts")
    .eq("channel", "indexnow")
    .eq("status", "failed")
    .lt("attempts", 5)
    .lte("next_retry_at", new Date().toISOString())
    .limit(limit);
  const rows = (data ?? []) as { id: number; url: string; post_id: string | null }[];
  for (const r of rows) await submitToIndexNow([r.url], { triggeredBy: "retry", postId: r.post_id, submissionId: r.id });
  return rows.length;
}

export interface IndexingStep {
  name: string;
  status: "done" | "failed" | "skipped";
  message: string;
}

export async function requestIndexing(postId: string, user: SeoUser, opts: { manualRequested?: boolean }, meta?: RequestMeta) {
  const row = await loadPost(postId);
  const url = postCanonical(row);
  const inspectLink = `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(SITE_URL + "/")}&id=${encodeURIComponent(url)}`;
  if (opts.manualRequested) {
    await db().from("seo_indexing_submissions").insert({ post_id: postId, url, channel: "gsc_manual", action: "submit", triggered_by: "user", user_id: user.id, status: "submitted", completed_at: new Date().toISOString() });
    await logAudit({ actorId: user.id, actorRole: user.roles.join(","), action: "indexing.manual_request", entityType: "post", entityId: postId, afterState: { url }, meta });
    return { message: "Manual request recorded. Google index status stays unchanged until an inspection confirms it.", url, inspectLink };
  }
  const p = rowToPayload(row);
  const reasons: string[] = [];
  if (row.status !== "published") reasons.push("The post is not published.");
  if (!p.robotsIndex) reasons.push("The post is set to noindex.");
  if (p.canonicalUrl && p.canonicalUrl.replace(/\/$/, "") !== (SITE_URL + pathOf(row)).replace(/\/$/, "")) reasons.push("The canonical URL points elsewhere.");
  if (reasons.length) throw new SeoError(422, "not_indexable", "This post cannot be submitted for indexing.", { reasons });
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db().from("seo_indexing_submissions").select("id", { count: "exact", head: true }).eq("url", url).eq("triggered_by", "user").neq("channel", "gsc_manual").gte("requested_at", since);
  if ((count ?? 0) > 0) throw new SeoError(429, "rate_limited", "Indexing was already requested for this URL in the last hour.");

  const steps: IndexingStep[] = [{ name: "Indexability check", status: "done", message: "The post is published and indexable." }];
  try {
    const r = await submitSitemap(true);
    steps.push({ name: "Search Console sitemap", status: r.submitted ? "done" : "skipped", message: r.submitted ? r.message : "Connect Search Console with full access to submit sitemaps." });
  } catch (err) {
    steps.push({ name: "Search Console sitemap", status: "failed", message: err instanceof SeoError ? err.message : "The sitemap could not be submitted." });
  }
  const s = await getIndexingSettings();
  if (!s.indexnowEnabled) steps.push({ name: "IndexNow", status: "skipped", message: "IndexNow is turned off." });
  else {
    const r = await submitToIndexNow([url], { triggeredBy: "user", userId: user.id, postId });
    steps.push({ name: "IndexNow", status: r.status === "failed" ? "failed" : "done", message: r.status === "failed" ? `IndexNow answered ${r.code ?? "no response"}. It will be retried.` : "Sent to IndexNow (Bing and other participating engines; not used by Google)." });
    await logAudit({ actorId: user.id, actorRole: user.roles.join(","), action: "indexing.indexnow_submit", entityType: "post", entityId: postId, afterState: { url, status: r.status }, meta });
  }
  steps.push({ name: "Request in Google Search Console", status: "skipped", message: 'Open the link below and press "Request indexing" (Google offers no API for this).' });
  return { steps, url, inspectLink };
}

export type IndexStatus = "not_submitted" | "submitted" | "accepted" | "crawled" | "indexed" | "not_indexed" | "failed" | "not_published";

export async function postIndexing(postId: string) {
  const row = await loadPost(postId);
  const [subs, insp] = await Promise.all([
    db().from("seo_indexing_submissions").select("*").eq("post_id", postId).order("requested_at", { ascending: false }).limit(50),
    db().from("seo_index_inspections").select("*").eq("post_id", postId).order("inspected_at", { ascending: false }).limit(1),
  ]);
  const submissions = (subs.data ?? []) as { status: string }[];
  const inspection = ((insp.data ?? [])[0] ?? null) as { verdict: string | null; last_crawl_time: string | null; google_canonical: string | null; user_canonical: string | null } | null;
  let status: IndexStatus = "not_submitted";
  if (row.status !== "published") status = "not_published";
  else if (inspection?.verdict === "PASS") status = "indexed";
  else if (inspection?.verdict && inspection.last_crawl_time) status = inspection.verdict === "FAIL" || inspection.verdict === "NEUTRAL" ? "not_indexed" : "crawled";
  else if (submissions.some((s) => s.status === "accepted")) status = "accepted";
  else if (submissions.some((s) => s.status === "submitted")) status = "submitted";
  else if (submissions.length && submissions.every((s) => s.status === "failed")) status = "failed";
  const canonicalMismatch = !!(inspection?.google_canonical && inspection.user_canonical && inspection.google_canonical !== inspection.user_canonical);
  return { status, inspection, canonicalMismatch, submissions };
}

export async function indexingHistory(limit = 100) {
  return must(await db().from("seo_indexing_submissions").select("*").order("requested_at", { ascending: false }).limit(limit), "load the submission history");
}
