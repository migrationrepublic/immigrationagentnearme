import { describe, it, expect, vi } from "vitest";
import type { Query } from "../helpers/fake-supabase";

/**
 * Regression: the Supabase builder is thenable. buildQuery() is async, so it
 * must not return the builder bare, or `await` runs the query early and the
 * caller gets `{ data, error }` ("q.order is not a function").
 * The fake builder here is thenable exactly like the real one.
 */

const seen = vi.hoisted(() => ({ queries: [] as Query[] }));
vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const fake = createFakeSupabase((q) => {
    seen.queries.push(q);
    if (q.table === "seo_post_list" && q.filters.some(([m]) => m === "range")) {
      return { data: [{ id: "11111111-1111-1111-1111-111111111111", title: "Partner visa guide", slug: "partner-visa-guide", legacy_path: null, status: "published" }], count: 1 };
    }
    return { data: [] };
  });
  return { supabaseServer: { from: fake.from } };
});

import { exportCsv, filtersFromSearch, listPosts } from "@/modules/cms/services/post-list";
import { permissionsForRoles } from "@/modules/cms/core/permissions";

const user = { id: "u1", email: "a@b.c", name: "A", status: "active" as const, roles: ["super_admin" as const], permissions: permissionsForRoles(["super_admin"]), authUserId: "x" };

describe("posts list query", () => {
  it("lists posts with ordering and paging applied (thenable builder)", async () => {
    const r = await listPosts(filtersFromSearch(new URLSearchParams("orderby=title&order=asc&status=published")), user);
    expect(r.total).toBe(1);
    expect(r.items[0].url).toMatch(/\/partner-visa-guide\/$/);
    const main = seen.queries.find((q) => q.table === "seo_post_list" && q.filters.some(([m]) => m === "range"))!;
    expect(main.filters).toContainEqual(["order", "title", { ascending: true }]);
    expect(main.filters).toContainEqual(["eq", "status", "published"]);
  });

  it("exports CSV without crashing", async () => {
    const csv = await exportCsv(filtersFromSearch(new URLSearchParams("")), user);
    expect(csv.split("\n")[0]).toContain("Focus keyword");
  });
});
