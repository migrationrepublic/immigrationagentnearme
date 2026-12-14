import { describe, it, expect, vi, beforeEach } from "vitest";
import { PDFDocument } from "@cantoo/pdf-lib";
import type { Query } from "../helpers/fake-supabase";

/**
 * SignatureService.signDocument / declineSignatureRequest against an in-memory
 * database and a real PDF: field placements must come from the database, and
 * a request can only be completed once.
 */

const PNG_1x1 =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const REQUEST_ID = "33333333-3333-4333-8333-333333333333";

const db = vi.hoisted(() => ({
  request: null as Record<string, unknown> | null,
  conditionalUpdateWins: true,
  queries: [] as Query[],
  respond: null as unknown as (q: Query) => { data?: unknown; error?: unknown } | undefined,
}));

vi.mock("@/lib/supabase/admin", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const fake = createFakeSupabase((q) => db.respond(q));
  db.queries = fake.queries;
  return { supabaseServer: { from: fake.from } };
});

const pdfBytes = vi.hoisted(() => ({ value: Buffer.alloc(0) }));
vi.mock("@/lib/supabase/storage.service", () => ({
  StorageService: {
    download: vi.fn(async () => pdfBytes.value),
    upload: vi.fn(async (_b: string, path: string) => path),
    signedUrl: vi.fn(async () => "https://signed.example"),
  },
}));
vi.mock("@/modules/notifications/email.service", () => ({
  EmailService: {
    sendSignatureCompleted: vi.fn(async () => true),
    sendSignatureAdminCopy: vi.fn(async () => true),
    sendSignatureInvitation: vi.fn(async () => true),
  },
}));
vi.mock("@/lib/audit/audit.service", () => ({ AuditService: { log: vi.fn(async () => undefined) } }));

import { SignatureService } from "@/modules/crm/services/signature.service";
import { StorageService } from "@/lib/supabase/storage.service";

function baseRequest(status = "sent") {
  return {
    id: REQUEST_ID,
    status,
    signer_name: "Jane Signer",
    signer_email: "jane@example.com",
    signing_order: 1,
    expires_at: null,
    fields: [
      { id: "sig1", type: "signature", page: 1, x: 10, y: 70, w: 20, h: 8 },
      { id: "txt1", type: "text", page: 1, x: 10, y: 40, w: 40, h: 5, label: "Address" },
    ],
    document: { id: "doc-1", client_id: "client-1", name: "Visa Form", file_path: "client-1/doc.pdf" },
  };
}

beforeEach(async () => {
  vi.clearAllMocks();
  db.queries.length = 0;
  db.request = baseRequest();
  db.conditionalUpdateWins = true;
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]);
  pdfBytes.value = Buffer.from(await pdf.save());

  db.respond = (q) => {
    if (q.table === "signature_requests" && q.op === "select" && q.terminal === "single") {
      return { data: db.request };
    }
    if (q.table === "signature_requests" && q.op === "update") {
      return { data: db.conditionalUpdateWins ? { id: REQUEST_ID } : null };
    }
    if (q.table === "signature_requests" && q.op === "select") return { data: [] };
    return { data: null };
  };
});

const requestUpdate = () => db.queries.find((q) => q.table === "signature_requests" && q.op === "update");

describe("SignatureService.signDocument", () => {
  it("uses the admin-defined placements and only merges submitted values", async () => {
    const ok = await SignatureService.signDocument(REQUEST_ID, PNG_1x1, { ipAddress: "1.2.3.4" }, [
      { id: "txt1", value: "12 Example St" },
      { id: "injected", value: "attacker-added field" },
    ]);
    expect(ok).toBe(true);

    const payload = requestUpdate()!.payload as { status: string; fields: Array<Record<string, unknown>> };
    expect(payload.status).toBe("signed");
    expect(payload.fields).toHaveLength(2);
    expect(payload.fields.map((f) => f.id)).toEqual(["sig1", "txt1"]);
    expect(payload.fields[1]).toMatchObject({ x: 10, y: 40, w: 40, h: 5, type: "text", value: "12 Example St" });
  });

  it("caps typed values at 1000 characters", async () => {
    await SignatureService.signDocument(REQUEST_ID, PNG_1x1, {}, [{ id: "txt1", value: "x".repeat(5000) }]);
    const payload = requestUpdate()!.payload as { fields: Array<{ value?: string }> };
    expect(payload.fields[1].value).toHaveLength(1000);
  });

  it("completes the request only if it is still 'sent' (conditional update)", async () => {
    await SignatureService.signDocument(REQUEST_ID, PNG_1x1, {}, []);
    const upd = requestUpdate()!;
    expect(upd.filters).toContainEqual(["eq", "id", REQUEST_ID]);
    expect(upd.filters).toContainEqual(["eq", "status", "sent"]);
  });

  it("reports 'already signed' when a concurrent submission won", async () => {
    db.conditionalUpdateWins = false;
    await expect(SignatureService.signDocument(REQUEST_ID, PNG_1x1, {}, [])).rejects.toThrow(/already been signed/);
  });

  it.each([["draft"], ["signed"], ["declined"]])("refuses a %s request before touching the PDF", async (status) => {
    db.request = baseRequest(status);
    await expect(SignatureService.signDocument(REQUEST_ID, PNG_1x1, {}, [])).rejects.toThrow();
    expect(StorageService.download).not.toHaveBeenCalled();
    expect(requestUpdate()).toBeUndefined();
  });

  it("refuses an expired request", async () => {
    db.request = { ...baseRequest(), expires_at: "2000-01-01T00:00:00Z" };
    await expect(SignatureService.signDocument(REQUEST_ID, PNG_1x1, {}, [])).rejects.toThrow(/expired/);
    expect(StorageService.download).not.toHaveBeenCalled();
  });
});

describe("SignatureService.declineSignatureRequest", () => {
  beforeEach(() => {
    db.respond = (q) => {
      if (q.op === "select" && q.terminal === "single") return { data: { document_id: "doc-1", signer_email: "jane@example.com" } };
      if (q.op === "update") return { data: db.conditionalUpdateWins ? { id: REQUEST_ID } : null };
      return { data: null };
    };
  });

  it("only declines a request that is still awaiting signature", async () => {
    await expect(SignatureService.declineSignatureRequest(REQUEST_ID)).resolves.toBe(true);
    expect(requestUpdate()!.filters).toContainEqual(["eq", "status", "sent"]);
  });

  it("refuses to decline an already signed/declined request", async () => {
    db.conditionalUpdateWins = false;
    await expect(SignatureService.declineSignatureRequest(REQUEST_ID)).rejects.toThrow(/can no longer be changed/);
  });
});
