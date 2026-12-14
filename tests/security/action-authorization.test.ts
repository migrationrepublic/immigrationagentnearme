import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Server Actions are public HTTP endpoints. These tests call every admin-only
 * action as an anonymous attacker would and assert that (a) it is refused and
 * (b) no database query, storage call, PDF work or email happens.
 */

const h = vi.hoisted(() => ({ adminId: null as string | null, dbCalls: 0 }));

vi.mock("@/lib/auth", async () => {
  const { UserFacingError } = await import("@/lib/errors");
  return {
    getVerifiedAdminId: async () => h.adminId,
    requireAdmin: async () => {
      if (!h.adminId) throw new UserFacingError("You don't have permission to do this. Please sign in as an admin.");
      return h.adminId;
    },
  };
});

vi.mock("@/lib/supabase/admin", () => {
  const touch = () => {
    h.dbCalls++;
    throw new Error("database must not be reached");
  };
  return {
    supabaseServer: { from: touch, storage: { from: touch }, rpc: touch },
  };
});

const serviceSpies = vi.hoisted(() => ({
  storage: { upload: vi.fn(), download: vi.fn(), delete: vi.fn(), signedUrl: vi.fn() },
  document: { createDocument: vi.fn(), reviewDocument: vi.fn() },
  pdf: { readAcroForm: vi.fn(), fillAcroForm: vi.fn(), generateDocument: vi.fn(), mergePdfs: vi.fn() },
  signature: {
    createSignatureRequest: vi.fn(),
    sendReminder: vi.fn(),
    activateRequests: vi.fn(),
    getRequestByToken: vi.fn(),
    signDocument: vi.fn(),
    declineSignatureRequest: vi.fn(),
  },
}));

vi.mock("@/lib/supabase/storage.service", () => ({ StorageService: serviceSpies.storage }));
vi.mock("@/modules/crm/services/document.service", () => ({ DocumentService: serviceSpies.document }));
vi.mock("@/modules/crm/services/pdf.service", () => ({ PDFService: serviceSpies.pdf }));
vi.mock("@/modules/crm/services/signature.service", () => ({ SignatureService: serviceSpies.signature }));
vi.mock("@/lib/errors/error.service", async () => {
  const { toUserMessage } = await import("@/lib/errors");
  return {
    ErrorService: {
      handle: (e: unknown, _c: string, _u: unknown, _a: unknown, fallback: string) => ({
        success: false,
        error: toUserMessage(e, fallback),
      }),
    },
  };
});
vi.mock("next/headers", () => ({ headers: async () => new Map() }));

import * as documentActions from "@/modules/crm/actions/document";
import * as signatureActions from "@/modules/crm/actions/signature";
import * as storageActions from "@/modules/crm/actions/storage";

const UUID = "11111111-1111-4111-8111-111111111111";

const allSpies = () =>
  Object.values(serviceSpies).flatMap((group) => Object.values(group) as Array<ReturnType<typeof vi.fn>>);

beforeEach(() => {
  vi.clearAllMocks();
  h.adminId = null;
  h.dbCalls = 0;
});

const anonymousCalls: Array<[string, () => Promise<unknown>]> = [
  ["uploadDocumentAction", () => documentActions.uploadDocumentAction({ client_id: UUID, name: "x.pdf", file_path: "a/x.pdf" })],
  ["reviewDocumentAction", () => documentActions.reviewDocumentAction({ document_id: UUID, status: "approved" })],
  ["extractPdfFieldsAction", () => documentActions.extractPdfFieldsAction("form.pdf")],
  ["saveFieldMappingsAction", () => documentActions.saveFieldMappingsAction({ templateId: UUID, mappings: [] })],
  ["previewFillPdfAction", () => documentActions.previewFillPdfAction(UUID, {})],
  ["generateFilledDocumentAction", () => documentActions.generateFilledDocumentAction(UUID)],
  ["mergePdfsAction", () => documentActions.mergePdfsAction(["JVBERi0="])],
  ["createSignatureRequestAction", () => signatureActions.createSignatureRequestAction({ document_id: UUID, signer_email: "a@b.co", signer_name: "Attacker" })],
  ["sendSignatureReminderAction", () => signatureActions.sendSignatureReminderAction(UUID)],
  ["getSignatureRequestsByDocumentAction", () => signatureActions.getSignatureRequestsByDocumentAction(UUID)],
  ["sendSignatureRequestsAction", () => signatureActions.sendSignatureRequestsAction({ document_id: UUID, requests: [] })],
  ["uploadFileAction(documents)", () => storageActions.uploadFileAction({ bucket: "documents", path: "x.pdf", base64Data: "AA==" })],
  ["uploadFileAction(signed)", () => storageActions.uploadFileAction({ bucket: "signed", path: "x.pdf", base64Data: "AA==" })],
  ["createSignedUploadUrlAction", () => storageActions.createSignedUploadUrlAction({ bucket: "documents", path: "x.pdf" })],
  ["getSignedUrlAction", () => storageActions.getSignedUrlAction({ bucket: "documents", path: "client/passport.pdf" })],
  ["deleteFileAction", () => storageActions.deleteFileAction({ bucket: "signed", path: "x.pdf" })],
];

describe("admin-only Server Actions refuse anonymous callers", () => {
  it.each(anonymousCalls)("%s is refused with no side effects", async (_name, call) => {
    const result = (await call()) as { success: boolean; error?: string };
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/permission/i);
    expect(h.dbCalls).toBe(0);
    for (const spy of allSpies()) expect(spy).not.toHaveBeenCalled();
  });
});

describe("storage actions validate bucket and path even for admins", () => {
  beforeEach(() => {
    h.adminId = UUID;
    serviceSpies.storage.signedUrl.mockResolvedValue("https://signed.example/url");
  });

  it.each([
    ["unknown bucket", { bucket: "avatars", path: "x.pdf" }],
    ["path traversal", { bucket: "documents", path: "../signed/x.pdf" }],
    ["absolute path", { bucket: "documents", path: "/etc/x.pdf" }],
    ["backslash path", { bucket: "documents", path: "a\\b.pdf" }],
    ["empty segment", { bucket: "documents", path: "a//b.pdf" }],
  ])("rejects %s", async (_label, target) => {
    const res = await storageActions.getSignedUrlAction(target);
    expect(res.success).toBe(false);
    expect(serviceSpies.storage.signedUrl).not.toHaveBeenCalled();
  });

  it("allows real admin paths, including file names with double dots", async () => {
    const res = await storageActions.getSignedUrlAction({ bucket: "documents", path: "signatures/171_report..final.pdf" });
    expect(res).toEqual({ success: true, signedUrl: "https://signed.example/url" });
  });

  it("caps signed URL lifetime at one hour", async () => {
    await storageActions.getSignedUrlAction({ bucket: "signed", path: "a/b.pdf", expiresIn: 60 * 60 * 24 * 365 });
    expect(serviceSpies.storage.signedUrl).toHaveBeenCalledWith("signed", "a/b.pdf", 3600);
  });
});

describe("document review attribution", () => {
  it("records the verified admin as reviewer, ignoring a browser-supplied verifier", async () => {
    h.adminId = UUID;
    serviceSpies.document.reviewDocument.mockResolvedValue(true);
    const spoofed = "99999999-9999-4999-8999-999999999999";
    await documentActions.reviewDocumentAction({ document_id: UUID, status: "approved", verified_by: spoofed });
    expect(serviceSpies.document.reviewDocument).toHaveBeenCalledWith(UUID, "approved", undefined, UUID);
  });
});
