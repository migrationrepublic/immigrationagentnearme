import "server-only";
import { permissionsForRoles } from "../core/permissions";
import { db } from "./db";
import { logAudit } from "./audit";
import type { SeoUser } from "./auth";
import { publishPost, purgeExpiredTrash } from "./posts";
import { runDueVerifications } from "./verify";
import { checkExternalLinks } from "./links";
import { retryFailedIndexNow } from "./indexing";
import { gscStatus, runInspectionCadence, submitSitemap, syncSearchAnalytics } from "./gsc";

/** The outbox scheduler and cron (spec §15). Each step is isolated. */

const SYSTEM: SeoUser = { id: "00000000-0000-0000-0000-000000000000", email: "system", name: "Scheduler", status: "active", roles: ["super_admin"], permissions: permissionsForRoles(["super_admin"]), authUserId: "" };

async function step<T>(name: string, fn: () => Promise<T>): Promise<{ ok: boolean; result?: T; error?: string }> {
  try {
    return { ok: true, result: await fn() };
  } catch (err) {
    console.error(`[cms/jobs] ${name} failed:`, err);
    return { ok: false, error: (err as Error).message };
  }
}

/** Publishes due scheduled posts through the outbox. */
export async function publishDueScheduled(): Promise<{ published: number; failed: number }> {
  const now = new Date().toISOString();
  // Overdue scheduled posts without a pending job get one.
  const overdue = ((await db().from("seo_posts").select("id, scheduled_at").eq("status", "scheduled").lte("scheduled_at", now)).data ?? []) as { id: string; scheduled_at: string }[];
  for (const p of overdue) {
    const { data } = await db().from("seo_scheduled_jobs").select("id").eq("event_type", "post.scheduled_publish").eq("aggregate_id", p.id).in("status", ["pending", "processing"]).limit(1);
    if (!data?.length) await db().from("seo_scheduled_jobs").insert({ event_type: "post.scheduled_publish", aggregate_id: p.id, available_at: p.scheduled_at });
  }
  let published = 0;
  let failed = 0;
  for (let i = 0; i < 25; i++) {
    const { data } = await db().rpc("seo_claim_job");
    const job = ((data ?? []) as { id: number; event_type: string; aggregate_id: string; attempts: number }[])[0];
    if (!job) break;
    if (job.event_type !== "post.scheduled_publish") {
      await db().from("seo_scheduled_jobs").update({ status: "done" }).eq("id", job.id);
      continue;
    }
    const post = (await db().from("seo_posts").select("id, status, created_by").eq("id", job.aggregate_id).maybeSingle()).data as { id: string; status: string; created_by: string | null } | null;
    if (!post || post.status !== "scheduled") {
      await db().from("seo_scheduled_jobs").update({ status: "done", last_error: "no longer scheduled" }).eq("id", job.id);
      continue;
    }
    // Acts as the post's creator.
    const creator = post.created_by
      ? (((await db().from("seo_users").select("id, email, name, seo_user_roles(role_id)").eq("id", post.created_by).maybeSingle()).data ?? null) as { id: string; email: string; name: string; seo_user_roles: { role_id: string }[] } | null)
      : null;
    const actor: SeoUser = creator
      ? { ...SYSTEM, id: creator.id, email: creator.email, name: creator.name }
      : SYSTEM;
    try {
      await publishPost(post.id, true, actor, undefined, { scheduler: true });
      await db().from("seo_scheduled_jobs").update({ status: "done", last_error: null }).eq("id", job.id);
      published++;
    } catch (err) {
      const attempts = job.attempts;
      if (attempts >= 3) {
        await db().from("seo_scheduled_jobs").update({ status: "failed", last_error: (err as Error).message }).eq("id", job.id);
        await logAudit({ actorId: null, actorRole: "system", action: "post.schedule_failed", entityType: "post", entityId: post.id, afterState: { error: (err as Error).message } });
        failed++;
      } else {
        await db().from("seo_scheduled_jobs").update({ status: "pending", available_at: new Date(Date.now() + 10 * 60_000).toISOString(), last_error: (err as Error).message }).eq("id", job.id);
      }
    }
  }
  return { published, failed };
}

export async function runSeoScheduler() {
  const gsc = await gscStatus().catch(() => null);
  return {
    scheduled: await step("publish scheduled", publishDueScheduled),
    searchConsole: await step("search console", async () => {
      if (!gsc?.connected) return "not connected";
      const sitemap = await submitSitemap(false).catch((e) => ({ submitted: false, message: (e as Error).message }));
      const inspected = await runInspectionCadence(40);
      const analytics = await syncSearchAnalytics();
      return { sitemap, inspected, analytics };
    }),
    liveVerifications: await step("live verification", () => runDueVerifications(10)),
    linkCheck: await step("link check", () => checkExternalLinks(60)),
    trash: await step("purge trash", purgeExpiredTrash),
    indexingRetries: await step("indexing retries", () => retryFailedIndexNow(20)),
  };
}

let lastTick = 0;
/** Throttled to once a minute per instance; never throws (spec §15). */
export async function tickScheduler(): Promise<void> {
  if (Date.now() - lastTick < 60_000) return;
  lastTick = Date.now();
  try {
    await publishDueScheduled();
  } catch (err) {
    console.error("[cms/jobs] tick failed:", err);
  }
}
