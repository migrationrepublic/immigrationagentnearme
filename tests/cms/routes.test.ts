import { describe, it, expect, vi } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Every /api/v1 route must refuse an anonymous caller (spec §3.3, §19).
 * Route files are discovered from disk, so new routes are covered automatically.
 */

vi.mock("@/modules/cms/services/auth", () => ({
  getSeoAuthUncached: async () => ({ user: null, reason: "signed_out" }),
  getSeoAuth: async () => ({ user: null, reason: "signed_out" }),
}));
const dbTouched = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseServer: new Proxy({}, { get: () => { dbTouched.n++; throw new Error("database must not be reached"); } }),
}));
const signOut = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/lib/supabase/server", () => ({ createClientForAction: async () => ({ auth: { signOut } }) }));

const API_ROOT = fileURLToPath(new URL("../../src/app/api/v1", import.meta.url));

function findRoutes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return findRoutes(full);
    return name === "route.ts" ? [full] : [];
  });
}

// logout works signed-out (it just redirects); the IndexNow key file is public by design.
const PUBLIC_ROUTES = new Set(["auth/logout/route.ts", "indexnow-key/[key]/route.ts"]);
const routes = findRoutes(API_ROOT).map((f) => relative(API_ROOT, f).split("\\").join("/"));

describe("/api/v1 routes refuse anonymous callers", () => {
  it("found the routes", () => {
    expect(routes.length).toBeGreaterThanOrEqual(5);
  });

  it.each(routes.filter((r) => !PUBLIC_ROUTES.has(r)))("%s", async (route) => {
    const mod = await import(/* @vite-ignore */ join(API_ROOT, route));
    const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => typeof mod[m] === "function");
    expect(methods.length).toBeGreaterThan(0);
    for (const method of methods) {
      const req = new Request("https://site.test/api/v1/x", {
        method,
        headers: { origin: "https://site.test", host: "site.test" },
        body: method === "GET" ? undefined : "{}",
      });
      const res: Response = await mod[method](req, { params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000000" }) });
      expect(res.status, `${method} ${route}`).toBe(401);
    }
    expect(dbTouched.n).toBe(0);
  });

  it("logout refuses cross-site requests and redirects same-origin ones to the login page", async () => {
    const { POST } = await import("@/app/api/v1/auth/logout/route");
    const cross = await POST(new Request("https://site.test/api/v1/auth/logout", { method: "POST", headers: { origin: "https://evil.test", host: "site.test" } }));
    expect(cross.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
    const ok = await POST(new Request("https://site.test/api/v1/auth/logout", { method: "POST", headers: { origin: "https://site.test", host: "site.test" } }));
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("https://site.test/seo-admin/login");
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
