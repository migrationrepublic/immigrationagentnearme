import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Public signing actions: the secret token from the emailed link must be the
 * only credential, and only requests awaiting signature can be acted on.
 */

const sig = vi.hoisted(() => ({
  getRequestByToken: vi.fn(),
  signDocument: vi.fn(),
  declineSignatureRequest: vi.fn(),
}));
const storage = vi.hoisted(() => ({ signedUrl: vi.fn() }));

vi.mock("@/modules/crm/services/signature.service", () => ({ SignatureService: sig }));
vi.mock("@/lib/supabase/storage.service", () => ({ StorageService: storage }));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn(), getVerifiedAdminId: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseServer: {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Map([["x-forwarded-for", "203.0.113.9"], ["user-agent", "vitest"]]),
}));

import { getSignatureRequestByTokenAction, updateSignatureStatusAction } from "@/modules/crm/actions/signature";

const TOKEN = "a".repeat(64);
const REQUEST_ID = "22222222-2222-4222-8222-222222222222";

function requestWith(status: string, opts: { isExpired?: boolean; bucket?: string } = {}) {
  return {
    request: {
      id: REQUEST_ID,
      status,
      signer_name: "Jane Signer",
      signer_email: "jane@example.com",
      expires_at: null,
      signed_at: null,
      fields: [{ id: "f1", type: "signature", page: 1, x: 10, y: 10, w: 20, h: 8 }],
    },
    documentName: "Visa Form",
    documentPath: "client/doc.pdf",
    documentBucket: opts.bucket ?? "documents",
    isExpired: opts.isExpired ?? false,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.signedUrl.mockResolvedValue("https://signed.example/doc.pdf");
  sig.signDocument.mockResolvedValue(true);
  sig.declineSignatureRequest.mockResolvedValue(true);
});

describe("getSignatureRequestByTokenAction", () => {
  it("rejects malformed tokens without a lookup", async () => {
    const res = await getSignatureRequestByTokenAction("../../etc");
    expect(res.success).toBe(false);
    expect(sig.getRequestByToken).not.toHaveBeenCalled();
  });

  it("returns a short-lived document URL for a request awaiting signature", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent"));
    const res = await getSignatureRequestByTokenAction(TOKEN);
    expect(res).toMatchObject({ success: true, status: "sent", pdfUrl: "https://signed.example/doc.pdf" });
    expect(storage.signedUrl).toHaveBeenCalledWith("documents", "client/doc.pdf", 3600);
  });

  it("never exposes the storage path, bucket or request id", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent"));
    const res = await getSignatureRequestByTokenAction(TOKEN);
    expect(res).not.toHaveProperty("documentPath");
    expect(res).not.toHaveProperty("documentBucket");
    expect(res).not.toHaveProperty("requestId");
  });

  it("falls back to the other bucket if the file isn't where status suggests", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent", { bucket: "signed" }));
    storage.signedUrl.mockRejectedValueOnce(new Error("Object not found")).mockResolvedValueOnce("https://fallback");
    const res = await getSignatureRequestByTokenAction(TOKEN);
    expect(res).toMatchObject({ success: true, pdfUrl: "https://fallback" });
    expect(storage.signedUrl).toHaveBeenLastCalledWith("documents", "client/doc.pdf", 3600);
  });

  it.each([["signed"], ["declined"]])("does not issue a document URL once %s", async (status) => {
    sig.getRequestByToken.mockResolvedValue(requestWith(status));
    const res = await getSignatureRequestByTokenAction(TOKEN);
    expect(res).toMatchObject({ success: true, pdfUrl: null });
    expect(storage.signedUrl).not.toHaveBeenCalled();
  });

  it("does not issue a document URL for an expired link", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent", { isExpired: true }));
    const res = await getSignatureRequestByTokenAction(TOKEN);
    expect(res).toMatchObject({ success: true, isExpired: true, pdfUrl: null });
    expect(storage.signedUrl).not.toHaveBeenCalled();
  });

  it("refuses draft requests (later signers whose turn hasn't come)", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("draft"));
    const res = await getSignatureRequestByTokenAction(TOKEN);
    expect(res.success).toBe(false);
    expect(storage.signedUrl).not.toHaveBeenCalled();
  });
});

describe("updateSignatureStatusAction", () => {
  const signInput = { token: TOKEN, status: "signed" as const, signature_image_base64: "data:image/png;base64,AAAA" };

  it("cannot be called with a request id instead of the token", async () => {
    const res = await updateSignatureStatusAction({ request_id: REQUEST_ID, status: "signed" } as never);
    expect(res).toEqual({ success: false, error: "This signing link is invalid. Please use the link from your email." });
    expect(sig.signDocument).not.toHaveBeenCalled();
    expect(sig.declineSignatureRequest).not.toHaveBeenCalled();
  });

  it("rejects unknown tokens", async () => {
    sig.getRequestByToken.mockResolvedValue(null);
    const res = await updateSignatureStatusAction(signInput);
    expect(res.success).toBe(false);
    expect(sig.signDocument).not.toHaveBeenCalled();
  });

  it.each([["signed"], ["declined"], ["draft"]])("refuses to sign a %s request", async (status) => {
    sig.getRequestByToken.mockResolvedValue(requestWith(status));
    const res = await updateSignatureStatusAction(signInput);
    expect(res.success).toBe(false);
    expect(sig.signDocument).not.toHaveBeenCalled();
  });

  it("refuses to sign an expired request", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent", { isExpired: true }));
    const res = await updateSignatureStatusAction(signInput);
    expect(res.success).toBe(false);
    expect(sig.signDocument).not.toHaveBeenCalled();
  });

  it("signs the request resolved from the token, passing only field ids and values", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent"));
    const res = await updateSignatureStatusAction({
      ...signInput,
      fields: [{ id: "f1", type: "signature", page: 9, x: 99, y: 99, w: 1, h: 1, value: "x" } as never],
    });
    expect(res).toEqual({ success: true });
    expect(sig.getRequestByToken).toHaveBeenCalledWith(TOKEN);
    const [requestId, , meta, fields] = sig.signDocument.mock.calls[0];
    expect(requestId).toBe(REQUEST_ID);
    expect(meta).toEqual({ ipAddress: "203.0.113.9", userAgent: "vitest" });
    expect(fields).toEqual([{ id: "f1", value: "x" }]); // position/type stripped
  });

  it("declines only via a valid token on a pending request", async () => {
    sig.getRequestByToken.mockResolvedValue(requestWith("sent"));
    const res = await updateSignatureStatusAction({ token: TOKEN, status: "declined" });
    expect(res).toEqual({ success: true });
    expect(sig.declineSignatureRequest).toHaveBeenCalledWith(REQUEST_ID);
  });
});
