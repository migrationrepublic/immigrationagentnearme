import { describe, it, expect, vi, beforeEach } from "vitest";
const h = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getSession: vi.fn(),
  admins: new Set<string>(),
  adminLookupError: null as unknown,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClientForAction: async () => ({ auth: { getClaims: h.getClaims, getSession: h.getSession } }),
}));

vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase: make } = await import("../helpers/fake-supabase");
  const db = make((q) => {
    if (q.table === "admins") {
      if (h.adminLookupError) return { error: h.adminLookupError };
      const id = q.filters.find(([m, c]) => m === "eq" && c === "id")?.[2] as string;
      return { data: h.admins.has(id) ? { id } : null };
    }
  });
  return {
    supabaseServer: { from: db.from }
  };
});

import { getVerifiedAdminId, requireAdmin } from "@/lib/auth";
import { checkIsAdminAction } from "@/modules/crm/actions/admin";
import { UserFacingError } from "@/lib/errors";

const ADMIN = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

beforeEach(() => {
  vi.clearAllMocks();
  h.admins = new Set([ADMIN]);
  h.adminLookupError = null;
  // getSession must never be used for authorization — make any use obvious.
  h.getSession.mockImplementation(() => {
    throw new Error("getSession() must not be used for authorization");
  });
});

describe("getVerifiedAdminId", () => {
  it("returns the id for a verified JWT belonging to an admin", async () => {
    h.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    await expect(getVerifiedAdminId()).resolves.toBe(ADMIN);
    expect(h.getSession).not.toHaveBeenCalled();
  });

  it("returns null for a verified user who is not an admin", async () => {
    h.getClaims.mockResolvedValue({ data: { claims: { sub: USER } }, error: null });
    await expect(getVerifiedAdminId()).resolves.toBeNull();
  });

  it("returns null when the JWT fails verification (forged/expired cookie)", async () => {
    h.getClaims.mockResolvedValue({ data: null, error: new Error("invalid JWT signature") });
    await expect(getVerifiedAdminId()).resolves.toBeNull();
  });

  it("returns null when there is no session at all", async () => {
    h.getClaims.mockResolvedValue({ data: null, error: null });
    await expect(getVerifiedAdminId()).resolves.toBeNull();
  });

  it("fails closed when the admins lookup errors", async () => {
    h.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    h.adminLookupError = { message: "db down" };
    await expect(getVerifiedAdminId()).resolves.toBeNull();
  });

  it("fails closed when verification throws", async () => {
    h.getClaims.mockRejectedValue(new Error("network"));
    await expect(getVerifiedAdminId()).resolves.toBeNull();
  });
});

describe("requireAdmin", () => {
  it("throws a user-facing error for non-admins", async () => {
    h.getClaims.mockResolvedValue({ data: { claims: { sub: USER } }, error: null });
    await expect(requireAdmin()).rejects.toBeInstanceOf(UserFacingError);
  });

  it("returns the admin id for admins", async () => {
    h.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    await expect(requireAdmin()).resolves.toBe(ADMIN);
  });
});

describe("checkIsAdminAction (used by every CRM action)", () => {
  it("uses verified claims, not getSession", async () => {
    h.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    await expect(checkIsAdminAction()).resolves.toEqual({ isAdmin: true });
    expect(h.getClaims).toHaveBeenCalled();
    expect(h.getSession).not.toHaveBeenCalled();
  });

  it("denies unverified sessions", async () => {
    h.getClaims.mockResolvedValue({ data: null, error: new Error("bad signature") });
    await expect(checkIsAdminAction()).resolves.toEqual({ isAdmin: false });
  });
});
