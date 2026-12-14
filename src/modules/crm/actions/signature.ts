"use server";

import { SignatureService } from "@/modules/crm/services/signature.service";
import { supabaseServer } from "@/lib/supabase/admin";
import { headers } from "next/headers";
import { z } from "zod";
import { actionError, UserFacingError } from "@/lib/errors";
import { requireAdmin } from "@/lib/auth";
import { StorageService } from "@/lib/supabase/storage.service";

// ── Input Schemas ─────────────────────────────────────────────────────────────

const CreateSignatureRequestSchema = z.object({
  document_id: z.string().uuid("Invalid document ID"),
  signer_email: z.string().email("Invalid signer email address"),
  signer_name: z.string().min(2, "Signer name is required"),
  expires_at: z.string().optional(),
  fields: z.array(z.any()).optional(),
  signing_order: z.number().int().optional(),
  signing_message: z.string().optional(),
  status: z.string().optional(),
});

const SigningTokenSchema = z
  .string({ error: "This signing link is invalid. Please use the link from your email." })
  .min(16, "This signing link is invalid. Please use the link from your email.")
  .regex(/^[a-f0-9]+$/, "This signing link is invalid. Please use the link from your email.");

const UpdateSignatureStatusSchema = z.object({
  // The secret token from the emailed link is the signer's only credential.
  token: SigningTokenSchema,
  status: z.enum(["signed", "declined"]),
  signature_image_base64: z.string().optional(),
  // Only field ids + values are accepted from the signer. Field types and
  // positions are always taken from the database (set by the admin).
  fields: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        value: z.union([z.string(), z.boolean(), z.null()]).optional(),
      })
    )
    .max(500)
    .optional(),
});

export type CreateSignatureRequestInput = z.infer<typeof CreateSignatureRequestSchema>;
export type UpdateSignatureStatusInput = z.infer<typeof UpdateSignatureStatusSchema>;

// ── Admin Actions ─────────────────────────────────────────────────────────────

/**
 * Creates a new signature request + generates a secure token + sends invitation email.
 */
export async function createSignatureRequestAction(input: CreateSignatureRequestInput) {
  try {
    await requireAdmin();
    const validated = CreateSignatureRequestSchema.parse(input);
    const sigReq = await SignatureService.createSignatureRequest(validated);
    return { success: true as const, requestId: sigReq.id, token: sigReq.token };
  } catch (err) {
    return actionError("createSignatureRequestAction", err, "We couldn't create the signature request. Please try again.");
  }
}

/**
 * Sends a reminder email for a pending signature request.
 * Replaces the old ghost Supabase Edge Function call.
 */
export async function sendSignatureReminderAction(requestIdInput: string) {
  try {
    await requireAdmin();
    const requestId = z.string().uuid("Invalid request ID").parse(requestIdInput);
    const sent = await SignatureService.sendReminder(requestId);
    return sent
      ? { success: true as const }
      : { success: false, error: "We couldn't send the reminder email. Please try again." };
  } catch (err) {
    return actionError("sendSignatureReminderAction", err, "We couldn't send the reminder email. Please try again.");
  }
}

// ── Public Client Actions (no auth required — token-gated) ────────────────────

const PENDING_ONLY_MESSAGE =
  "This document isn't ready for your signature yet. You'll receive an email when it is.";

/**
 * Generates a short-lived URL for the document being signed. Only called after
 * the signing token has been validated and the request is awaiting signature.
 */
async function getSignerDocumentUrl(bucket: string, path: string): Promise<string> {
  try {
    return await StorageService.signedUrl(bucket, path, 3600);
  } catch (err) {
    // Approved documents without a fillable template stay in 'documents';
    // fall back to the other bucket rather than showing a broken viewer.
    const fallback = bucket === "signed" ? "documents" : "signed";
    try {
      return await StorageService.signedUrl(fallback, path, 3600);
    } catch {
      throw err;
    }
  }
}

/**
 * Looks up a signature request by its public URL token.
 * Returns only the data needed by the /sign/[token] page. The document URL is
 * issued here (token-gated) and only while the request is awaiting signature.
 */
export async function getSignatureRequestByTokenAction(tokenInput: string) {
  try {
    const token = SigningTokenSchema.parse(tokenInput);

    const result = await SignatureService.getRequestByToken(token);

    if (!result) {
      return { success: false, error: "This signing link is invalid or no longer available. Please contact the sender." };
    }

    const status = result.request.status;
    if (status === "draft") {
      return { success: false, error: PENDING_ONLY_MESSAGE };
    }

    const canSign = status === "sent" && !result.isExpired;
    const pdfUrl = canSign ? await getSignerDocumentUrl(result.documentBucket, result.documentPath) : null;

    return {
      success: true,
      signerName: result.request.signer_name,
      signerEmail: result.request.signer_email,
      status,
      documentName: result.documentName,
      pdfUrl,
      expiresAt: result.request.expires_at ?? null,
      isExpired: result.isExpired,
      signedAt: result.request.signed_at ?? null,
      fields: result.request.fields ?? [],
    };
  } catch (err) {
    return actionError("getSignatureRequestByTokenAction", err, "We couldn't open this signing link. Please check the link or contact the sender.");
  }
}

/**
 * Submits a drawn signature for a signature request (sign or decline).
 * The signer is identified ONLY by the secret token from their email link.
 * Reads IP + User-Agent from request headers for the audit trail.
 */
export async function updateSignatureStatusAction(input: UpdateSignatureStatusInput) {
  try {
    const validated = UpdateSignatureStatusSchema.parse(input);

    const result = await SignatureService.getRequestByToken(validated.token);
    if (!result) {
      throw new UserFacingError("This signing link is invalid or no longer available. Please contact the sender.");
    }
    const request = result.request;
    if (request.status === "signed") {
      throw new UserFacingError("This document has already been signed.");
    }
    if (request.status === "declined") {
      throw new UserFacingError("This signature request was declined and can no longer be signed.");
    }
    if (request.status !== "sent") {
      throw new UserFacingError(PENDING_ONLY_MESSAGE);
    }
    if (result.isExpired) {
      throw new UserFacingError("This signing link has expired. Please ask the sender for a new link.");
    }

    // Capture client metadata for the security audit trail
    const reqHeaders = await headers();
    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";
    const userAgent = reqHeaders.get("user-agent") || "Unknown Browser";

    let success = false;

    if (validated.status === "signed") {
      if (!validated.signature_image_base64) {
        throw new UserFacingError("Please draw your signature before submitting.");
      }
      success = await SignatureService.signDocument(
        request.id,
        validated.signature_image_base64,
        { ipAddress, userAgent },
        validated.fields
      );
    } else if (validated.status === "declined") {
      success = await SignatureService.declineSignatureRequest(request.id);
    }

    return success
      ? { success: true as const }
      : { success: false, error: "We couldn't save your response. Please try again." };
  } catch (err) {
    return actionError("updateSignatureStatusAction", err, "We couldn't save your response. Please try again.");
  }
}

const SendSignatureRequestsSchema = z.object({
  document_id: z.string().uuid("Invalid document ID"),
  requests: z.array(
    z.object({
      id: z.string().uuid("Invalid request ID"),
      fields: z.array(z.any()),
    })
  ),
});

export async function getSignatureRequestsByDocumentAction(documentIdInput: string) {
  try {
    await requireAdmin();
    const documentId = z.string().uuid("Invalid document ID").parse(documentIdInput);
    const { data, error } = await supabaseServer
      .from("signature_requests")
      .select("*")
      .eq("document_id", documentId)
      .order("signing_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) throw error;
    return { success: true as const, requests: data || [] };
  } catch (err) {
    return actionError("getSignatureRequestsByDocumentAction", err, "We couldn't load the signers for this document.");
  }
}

export type SendSignatureRequestsInput = z.infer<typeof SendSignatureRequestsSchema>

export async function sendSignatureRequestsAction(input: SendSignatureRequestsInput) {
  try {
    await requireAdmin();
    const validated = SendSignatureRequestsSchema.parse(input);
    const success = await SignatureService.activateRequests(validated.document_id, validated.requests);
    return success
      ? { success: true as const }
      : { success: false, error: "We couldn't send the document for signing. Please try again." };
  } catch (err) {
    return actionError("sendSignatureRequestsAction", err, "We couldn't send the document for signing. Please try again.");
  }
}
