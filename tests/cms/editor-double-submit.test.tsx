// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { emptyPayload } from "@/modules/cms/core/payload";
import { DEFAULT_GENERAL_SETTINGS } from "@/modules/cms/core/settings";
import { permissionsForRoles } from "@/modules/cms/core/permissions";
import type { EditorInit } from "@/components/seo-admin/editor/types";

/**
 * Regression (2026-11-29): clicking Publish twice on a NEW post while the first
 * publish was still running created a duplicate "…-2" post.
 */

const calls = vi.hoisted(() => ({ list: [] as { path: string; method: string }[], release: null as null | (() => void) }));

vi.mock("@/components/seo-admin/api-client", () => ({
  errorText: (m: string) => `Error: ${m}`,
  api: vi.fn(async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? (init.body !== undefined ? "POST" : "GET");
    calls.list.push({ path, method });
    if (path === "posts" && method === "POST") {
      // A slow create, like the dev server: the user clicks again meanwhile.
      await new Promise<void>((resolve) => (calls.release = resolve));
      return { ok: true, status: 201, data: { id: "11111111-1111-1111-1111-111111111111", version: 1 }, message: "Post saved successfully." };
    }
    return { ok: true, status: 200, data: { count: 0 }, message: "Published successfully!" };
  }),
}));

const { PostEditor } = await import("@/components/seo-admin/editor/PostEditor");

function init(): EditorInit {
  const permissions = permissionsForRoles(["super_admin"]);
  return {
    mode: "new",
    post: { id: null, status: "draft", postType: "post", version: 0, legacyPath: null, publishedAt: null, modifiedAt: null, scheduledAt: null, createdBy: "u1" },
    payload: { ...emptyPayload("post"), title: "Partner visa guide", slug: "partner-visa-guide" },
    featured: null,
    categories: [],
    tags: [],
    authors: [],
    postTypes: [{ id: "post", singular: "Post", plural: "Posts" }],
    settings: DEFAULT_GENERAL_SETTINGS,
    siteUrl: "https://immigrationagentnearme.com",
    user: { id: "u1", roles: ["super_admin"], permissions, name: "Admin" },
    brokenLinks: 0,
    revisionCount: 0,
    lock: null,
    canEdit: true,
  };
}

describe("post editor double submit", () => {
  beforeEach(() => {
    calls.list = [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(window, "location", { value: { ...window.location, assign: vi.fn() }, writable: true });
  });

  it("creates a new post only once when Publish is clicked twice", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => root.render(<PostEditor init={init()} />));

    const publish = () => Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Publish" || b.textContent === "Publishing…")!;
    await act(async () => {
      publish().click();
      publish().click(); // impatient second click while the create is still running
    });
    await act(async () => {
      calls.release?.();
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(async () => {
      publish()?.click(); // a third click while the editor is navigating
      await new Promise((r) => setTimeout(r, 0));
    });

    const creates = calls.list.filter((c) => c.path === "posts" && c.method === "POST");
    const publishes = calls.list.filter((c) => c.path.endsWith("/publish"));
    expect(creates).toHaveLength(1);
    expect(publishes).toHaveLength(1);
    expect(window.location.assign).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});
