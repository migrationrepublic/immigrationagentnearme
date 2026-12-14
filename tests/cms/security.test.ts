import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Server security primitives: encryption, signed tokens, audit redaction,
 * the API guard (auth, same-origin, permissions, error mapping).
 */

const h = vi.hoisted(() => ({
  env: { SEO_ENCRYPTION_KEY: "a-very-long-test-encryption-key" as string | undefined, SUPABASE_SERVICE_ROLE_KEY: "svc" },
  auth: { user: null as unknown, reason: "signed_out" as string },
  auditInsert: vi.fn(),
}));

vi.mock("@/config/env", () => ({ env: h.env }));
vi.mock("@/lib/supabase/admin", () => ({
  supabaseServer: { from: () => ({ insert: h.auditInsert }) },
}));
vi.mock("@/modules/cms/services/auth", () => ({
  getSeoAuthUncached: async () => h.auth,
  getSeoAuth: async () => h.auth,
}));

import { encryptString, decryptString, encryptJson, decryptJson, hmacSign, safeEqual, textHash } from "@/modules/cms/services/crypto";
import { redactSecrets, hashIp, logAudit } from "@/modules/cms/services/audit";
import { handler, isSameOrigin, readJson, json } from "@/modules/cms/services/api";
import { SeoError } from "@/modules/cms/services/errors";
import { permissionsForRoles } from "@/modules/cms/core/permissions";

const editor = { id: "u1", email: "e@x.co", name: "E", status: "active", roles: ["editor"], permissions: permissionsForRoles(["editor"]), authUserId: "a1" };

beforeEach(() => {
  vi.clearAllMocks();
  h.env.SEO_ENCRYPTION_KEY = "a-very-long-test-encryption-key";
  h.auth = { user: editor, reason: "" };
});

describe("encryption (AES-256-GCM)", () => {
  it("round-trips strings and JSON in the iv.tag.data format", () => {
    const enc = encryptString("refresh-token-123");
    expect(enc.split(".")).toHaveLength(3);
    expect(enc).not.toContain("refresh-token-123");
    expect(decryptString(enc)).toBe("refresh-token-123");
    expect(decryptJson(encryptJson({ a: 1, b: ["x"] }))).toEqual({ a: 1, b: ["x"] });
  });

  it("uses a fresh IV every time", () => {
    expect(encryptString("same")).not.toBe(encryptString("same"));
  });

  it("detects tampering", () => {
    const [iv, tag, data] = encryptString("secret").split(".");
    const flipped = Buffer.from(data, "base64");
    flipped[0] ^= 0xff;
    expect(() => decryptString([iv, tag, flipped.toString("base64")].join("."))).toThrow(SeoError);
  });

  it("refuses to work without a 16+ character key", () => {
    h.env.SEO_ENCRYPTION_KEY = undefined;
    expect(() => encryptString("x")).toThrow(/SEO_ENCRYPTION_KEY/);
  });
});

describe("signing and hashing", () => {
  it("signs deterministically and compares in constant time", () => {
    const a = hmacSign("u1|trash|id1,id2");
    expect(a).toBe(hmacSign("u1|trash|id1,id2"));
    expect(a).not.toBe(hmacSign("u1|trash|id1,id3"));
    expect(safeEqual(a, a)).toBe(true);
    expect(safeEqual(a, a.slice(0, -1) + (a.endsWith("0") ? "1" : "0"))).toBe(false);
    expect(safeEqual(a, "short")).toBe(false);
  });

  it("still signs when no encryption key is configured", () => {
    h.env.SEO_ENCRYPTION_KEY = undefined;
    expect(hmacSign("x")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes text case- and whitespace-insensitively for duplicate detection", () => {
    expect(textHash("  Partner Visa   Guide ")).toBe(textHash("partner visa guide"));
  });
});

describe("audit log", () => {
  it("redacts secrets recursively, including keys containing 'secret' or 'password'", () => {
    const out = redactSecrets({
      title: "ok",
      token: "t",
      nested: { refresh_token: "r", client_secret: "s", list: [{ password_hash: "p", keep: 1 }] },
      api_key: "k",
    });
    expect(out).toEqual({
      title: "ok",
      token: "[REDACTED]",
      nested: { refresh_token: "[REDACTED]", client_secret: "[REDACTED]", list: [{ password_hash: "[REDACTED]", keep: 1 }] },
      api_key: "[REDACTED]",
    });
  });

  it("stores a salted hash, never the raw IP", () => {
    const hashed = hashIp("203.0.113.7")!;
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toContain("203.0.113.7");
    expect(hashIp(null)).toBeNull();
  });

  it("writes redacted before/after and never throws when the write fails", async () => {
    h.auditInsert.mockResolvedValueOnce({ error: null });
    await logAudit({ actorId: "u1", action: "user.update", entityType: "user", afterState: { password: "x", role: "admin" }, meta: { ip: "1.2.3.4", userAgent: "UA" } });
    const row = h.auditInsert.mock.calls[0][0];
    expect(row).toMatchObject({ action: "user.update", after: { password: "[REDACTED]", role: "admin" }, user_agent: "UA" });
    expect(row.ip_hash).not.toBe("1.2.3.4");

    h.auditInsert.mockRejectedValueOnce(new Error("db down"));
    await expect(logAudit({ actorId: null, action: "x", entityType: "y" })).resolves.toBeUndefined();
  });
});

describe("same-origin rule (spec §3.3)", () => {
  const req = (method: string, headers: Record<string, string>) => new Request("https://site.test/api/v1/x", { method, headers });

  it("allows safe methods from anywhere", () => {
    expect(isSameOrigin(req("GET", { origin: "https://evil.test", host: "site.test" }))).toBe(true);
  });

  it("allows writes whose Origin host matches the request host or x-forwarded-host", () => {
    expect(isSameOrigin(req("POST", { origin: "https://site.test", host: "site.test" }))).toBe(true);
    expect(isSameOrigin(req("PATCH", { origin: "https://www.site.test", host: "internal:3000", "x-forwarded-host": "www.site.test" }))).toBe(true);
  });

  it("rejects cross-site writes and malformed origins", () => {
    expect(isSameOrigin(req("POST", { origin: "https://evil.test", host: "site.test" }))).toBe(false);
    expect(isSameOrigin(req("DELETE", { origin: "null", host: "site.test" }))).toBe(false);
  });

  it("without Origin, requires Sec-Fetch-Site: same-origin", () => {
    expect(isSameOrigin(req("PUT", { host: "site.test", "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(isSameOrigin(req("PUT", { host: "site.test", "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isSameOrigin(req("PUT", { host: "site.test" }))).toBe(false);
  });
});

describe("handler() guard and error mapping", () => {
  const sameOriginPost = (body?: string) =>
    new Request("https://site.test/api/v1/x", { method: "POST", headers: { origin: "https://site.test", host: "site.test" }, body });

  it("401 with the spec message when signed out", async () => {
    h.auth = { user: null, reason: "signed_out" };
    const res = await handler("post.read", async () => ({ ok: true }))(new Request("https://site.test/api"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated", message: "Session expired. Please log in again." });
  });

  it("403 for no access and for disabled accounts", async () => {
    h.auth = { user: null, reason: "no_access" };
    let res = await handler("session", async () => ({}))(new Request("https://site.test/api"));
    expect(res.status).toBe(403);
    expect((await res.json()).message).toBe("Your account does not have access to SEO Admin.");
    h.auth = { user: null, reason: "disabled" };
    res = await handler("session", async () => ({}))(new Request("https://site.test/api"));
    expect((await res.json()).message).toBe("Your SEO Admin account is disabled.");
  });

  it("403 invalid_csrf_token for a cross-site write", async () => {
    const fn = vi.fn();
    const res = await handler("post.create", fn)(
      new Request("https://site.test/api", { method: "POST", headers: { origin: "https://evil.test", host: "site.test" } })
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "invalid_csrf_token", message: "Cross-site request rejected. Reload the page and try again." });
    expect(fn).not.toHaveBeenCalled();
  });

  it("403 forbidden naming the missing permission", async () => {
    const fn = vi.fn();
    const res = await handler("users.manage", fn)(new Request("https://site.test/api"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden", message: "Permission 'users.manage' is required for this action." });
    expect(fn).not.toHaveBeenCalled();
  });

  it("runs the handler, passes awaited params and returns no-store JSON", async () => {
    const res = await handler<{ id: string }>("post.read", async ({ params, user }) => ({ id: params.id, who: user.email }))(
      new Request("https://site.test/api"),
      { params: Promise.resolve({ id: "p1" }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ id: "p1", who: "e@x.co" });
  });

  it("maps SeoError to its status, code, message and extra fields", async () => {
    const res = await handler("post.create", async () => {
      throw new SeoError(409, "version_conflict", "Someone else updated this post.", { current_version: 7 });
    })(sameOriginPost());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "version_conflict", message: "Someone else updated this post.", current_version: 7 });
  });

  it("hides unexpected errors behind a plain 500 message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handler("post.read", async () => {
      throw new Error("relation seo_posts violates xyz at 10.0.0.1");
    })(new Request("https://site.test/api"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: "server_error", message: "Something went wrong. Please try again." });
  });

  it("400 invalid_json for a malformed body; empty body reads as {}", async () => {
    const res = await handler("post.create", async ({ req }) => readJson(req))(sameOriginPost("{not json"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_json");
    const ok = await handler("post.create", async ({ req }) => readJson(req))(sameOriginPost(""));
    expect(await ok.json()).toEqual({});
  });

  it("passes a returned Response through (e.g. 201 via json())", async () => {
    const res = await handler("post.create", async () => json({ id: "new" }, 201))(sameOriginPost());
    expect(res.status).toBe(201);
  });
});
