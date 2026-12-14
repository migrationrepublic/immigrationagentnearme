import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Query } from "../helpers/fake-supabase";

/**
 * Post lifecycle guards (bug review 2026-11-29):
 *  - a live post cannot be scheduled or sent to review (that took it offline);
 *  - status changes return the new version, so the editor's next save is not
 *    rejected as "someone else updated this post".
 */

const state = vi.hoisted(() => ({ status: "draft", version: 3, queries: [] as Query[] }));

vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const fake = createFakeSupabase((q) => {
    state.queries.push(q);
    if (q.table === "seo_posts" && q.op === "select") {
      return { data: { id: "11111111-1111-1111-1111-111111111111", post_type: "post", status: state.status, version: state.version, title: "T", slug: "t", created_by: "u1", legacy_path: null, body_json: { blocks: [] } } };
    }
    return { data: null };
  });
  return { supabaseServer: { from: fake.from } };
});
vi.mock("@/modules/cms/services/audit", () => ({ logAudit: vi.fn(async () => {}), requestMeta: () => ({}) }));

const { schedulePost, submitForReview } = await import("@/modules/cms/services/posts");
const { permissionsForRoles } = await import("@/modules/cms/core/permissions");

const editor = { id: "u1", email: "e@x.y", name: "E", status: "active" as const, roles: ["editor" as const], permissions: permissionsForRoles(["editor"]), authUserId: "a" };
const ID = "11111111-1111-1111-1111-111111111111";
const future = () => new Date(Date.now() + 3600_000).toISOString();
const updates = () => state.queries.filter((q) => q.table === "seo_posts" && q.op === "update");

describe("post lifecycle guards", () => {
  beforeEach(() => {
    state.queries = [];
    state.version = 3;
  });

  it("refuses to schedule a published post (it would go offline) and changes nothing", async () => {
    state.status = "published";
    await expect(schedulePost(ID, future(), editor)).rejects.toMatchObject({ status: 409, code: "already_published" });
    expect(updates()).toHaveLength(0);
  });

  it("refuses to send a published or scheduled post to review", async () => {
    for (const status of ["published", "scheduled"]) {
      state.status = status;
      await expect(submitForReview(ID, editor)).rejects.toMatchObject({ status: 409, code: "already_live" });
    }
    expect(updates()).toHaveLength(0);
  });

  it("returns the new version after scheduling and submitting a draft", async () => {
    state.status = "draft";
    expect(await schedulePost(ID, future(), editor)).toMatchObject({ status: "scheduled", version: 4 });
    expect(await submitForReview(ID, editor)).toMatchObject({ status: "pending_review", version: 4 });
  });
});
