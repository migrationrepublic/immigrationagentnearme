import "server-only";
import { POST_STATUSES } from "../core/types";
import { db } from "./db";
import { backfillAllMissing } from "./scoring-store";

/** Dashboard aggregates (spec §7.2). */

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function dashboardData() {
  try {
    await backfillAllMissing(40);
  } catch (err) {
    console.error("[cms/dashboard] backfill failed:", err);
  }
  const count = async (fn: (q: any) => any) => (await fn(db().from("seo_post_list").select("id", { count: "exact", head: true }))).count ?? 0;
  const statusCounts = Object.fromEntries(await Promise.all(POST_STATUSES.map(async (s) => [s, await count((q) => q.eq("status", s))] as const)));

  const published = ((await db().from("seo_post_list").select("id, seo_score").eq("status", "published").limit(50_000)).data ?? []) as { id: string; seo_score: number | null }[];
  const ids = published.map((p) => p.id);
  const analyses: { overall: number | null; readability: number | null; geo: number | null; aeo: number | null }[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await db().from("seo_analysis").select("overall, readability, geo, aeo").in("post_id", ids.slice(i, i + 500));
    analyses.push(...((data ?? []) as any[]));
  }
  const avg = (k: "overall" | "readability" | "geo" | "aeo") => {
    const v = analyses.map((a) => a[k]).filter((x): x is number => typeof x === "number");
    return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null;
  };
  const scores = published.map((p) => p.seo_score).filter((s): s is number => typeof s === "number");
  const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const subs = ((await db().from("seo_indexing_submissions").select("status").gte("requested_at", since90).limit(50_000)).data ?? []) as { status: string }[];
  const subCount = (s: string) => subs.filter((x) => x.status === s).length;

  const issues = {
    missingMeta: await count((q) => q.neq("status", "trashed").or("meta_description_raw.is.null,meta_description_raw.eq.")),
    missingKeyword: await count((q) => q.neq("status", "trashed").or("focus_keyword.is.null,focus_keyword.eq.")),
    missingFeatured: await count((q) => q.neq("status", "trashed").is("featured_media_id", null)),
    noindex: await count((q) => q.neq("status", "trashed").eq("robots_index", false)),
    orphans: await count((q) => q.eq("status", "published").eq("links_incoming", 0)),
    lowScore: await count((q) => q.neq("status", "trashed").lt("seo_score", 60)),
  };

  const since30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const nf = ((await db().from("seo_not_found_daily").select("path, hits").gte("day", since30).limit(10_000)).data ?? []) as { path: string; hits: number }[];
  const by = new Map<string, number>();
  for (const r of nf) by.set(r.path, (by.get(r.path) ?? 0) + r.hits);
  const recent404 = [...by.entries()].map(([path, hits]) => ({ path, hits })).sort((a, b) => b.hits - a.hits).slice(0, 10);

  return {
    statusCounts,
    averages: { seo: avg("overall"), readability: avg("readability"), geo: avg("geo"), aeo: avg("aeo") },
    distribution: { good: scores.filter((s) => s >= 80).length, ok: scores.filter((s) => s >= 60 && s < 80).length, poor: scores.filter((s) => s < 60).length },
    indexing: { queued: subCount("queued"), submitted: subCount("submitted"), accepted: subCount("accepted"), failed: subCount("failed") },
    issues,
    recent404,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
