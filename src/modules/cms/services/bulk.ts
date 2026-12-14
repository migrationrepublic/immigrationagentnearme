import "server-only";
import { can, type Permission } from "../core/permissions";
import { db, must } from "./db";
import { SeoError } from "./errors";
import { hmacSign, safeEqual } from "./crypto";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";
import { deletePostPermanently, restorePost, trashPost } from "./posts";
import { afterContentSave } from "./effects";

/** Two-step bulk actions with a signed selection token (spec §7.3.1). */

export const BULK_ACTIONS: Record<string, { label: string; permission: Permission }> = {
  trash: { label: "Move to Trash", permission: "post.delete" },
  restore: { label: "Restore", permission: "post.delete" },
  index: { label: "Set to index", permission: "seo.edit_advanced" },
  noindex: { label: "Set to noindex", permission: "seo.edit_advanced" },
  sitemap_include: { label: "Include in sitemap", permission: "seo.edit_advanced" },
  sitemap_exclude: { label: "Exclude from sitemap", permission: "seo.edit_advanced" },
  delete_permanent: { label: "Delete Permanently", permission: "post.delete_permanent" },
};

export const bulkToken = (userId: string, action: string, ids: string[]) => hmacSign(`${userId}|${action}|${[...ids].sort().join(",")}`);

export async function runBulk(input: { action?: unknown; ids?: unknown; token?: unknown; confirm?: unknown }, user: SeoUser, meta?: RequestMeta) {
  const action = typeof input.action === "string" ? input.action : "";
  const def = BULK_ACTIONS[action];
  if (!def) throw new SeoError(422, "validation_error", "Choose a bulk action.");
  if (!can(user, def.permission)) throw new SeoError(403, "forbidden", `Permission '${def.permission}' is required for this action.`);
  const ids = Array.isArray(input.ids) ? [...new Set(input.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))] : [];
  if (!ids.length) throw new SeoError(422, "validation_error", "Select at least one post first.");
  if (action === "delete_permanent" && ids.length > 100) throw new SeoError(422, "validation_error", "Delete at most 100 posts at a time.");

  const affected = must(await db().from("seo_posts").select("id, title, status").in("id", ids), "load the selected posts") as { id: string; title: string; status: string }[];
  const token = bulkToken(user.id, action, ids);
  if (typeof input.token !== "string" || !input.token) {
    return { dryRun: true, count: affected.length, affected, token };
  }
  if (!safeEqual(input.token, token)) throw new SeoError(409, "selection_changed", "Selection changed. Review and confirm again.");
  if (action === "delete_permanent" && input.confirm !== "DELETE") throw new SeoError(422, "confirmation_required", "Type DELETE to confirm.");

  let updated = 0;
  const failed: string[] = [];
  for (const post of affected) {
    try {
      if (action === "trash") await trashPost(post.id, "410", null, user, meta);
      else if (action === "restore") await restorePost(post.id, user, meta);
      else if (action === "delete_permanent") await deletePostPermanently(post.id, "DELETE", user, meta);
      else {
        const seo = (must(await db().from("seo_post_seo").select("robots_index").eq("post_id", post.id).maybeSingle(), "load the post") as { robots_index: boolean } | null) ?? { robots_index: true };
        let patch: Record<string, boolean>;
        if (action === "index") patch = { robots_index: true };
        else if (action === "noindex") patch = { robots_index: false, sitemap_include: false };
        else if (action === "sitemap_include") {
          if (!seo.robots_index) throw new Error("noindex posts cannot be included in the sitemap");
          patch = { sitemap_include: true };
        } else patch = { sitemap_include: false };
        must(await db().from("seo_post_seo").upsert({ post_id: post.id, ...patch }, { onConflict: "post_id" }), "update the post");
        await afterContentSave(post.id, { published: post.status === "published" });
      }
      updated++;
    } catch (err) {
      failed.push(`${post.title}: ${err instanceof SeoError ? err.message : (err as Error).message}`);
    }
  }
  await logAudit({ actorId: user.id, actorRole: user.roles.join(","), action: `post.bulk_${action}`, entityType: "post", afterState: { ids, updated, failed: failed.length }, meta });
  return { dryRun: false, updated, failed, message: `${updated} post(s) updated, ${failed.length} failed${failed.length ? `: ${failed.join("; ")}` : "."}` };
}
