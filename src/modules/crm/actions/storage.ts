"use server";

import { z } from "zod";
import { StorageService } from "@/lib/supabase/storage.service";
import { ErrorService } from "@/lib/errors/error.service";
import { supabaseServer } from "@/lib/supabase/admin";
import { getVerifiedAdminId } from "@/lib/auth";

// Every action in this file is admin-only: they run with the service-role
// client, which bypasses storage RLS. Public signers get their document URL
// from getSignatureRequestByTokenAction (token-gated) instead.

const ALLOWED_BUCKETS = ["templates", "documents", "signed", "signatures", "temporary"] as const;

const StorageTargetSchema = z.object({
  bucket: z.enum(ALLOWED_BUCKETS),
  path: z
    .string()
    .min(1)
    .max(512)
    .refine(
      (p) =>
        !p.includes("\\") &&
        !/[\0-\x1f]/.test(p) &&
        // No absolute paths, empty segments, or "." / ".." traversal segments
        p.split("/").every((seg) => seg.length > 0 && seg !== "." && seg !== ".."),
      "Invalid file path"
    ),
});

const NOT_ADMIN = "You don't have permission to access files. Please sign in as an admin.";

/**
 * Server Action: Uploads a file sent from client as Base64 to a storage bucket.
 */
export async function uploadFileAction(payload: {
  bucket: string;
  path: string;
  base64Data: string;
  mimeType?: string;
}) {
  try {
    if (!(await getVerifiedAdminId())) {
      return { success: false, error: NOT_ADMIN };
    }
    const { bucket, path } = StorageTargetSchema.parse(payload);

    // Decode base64 body to a Node Buffer
    const buffer = Buffer.from(payload.base64Data, "base64");

    const uploadedPath = await StorageService.upload(bucket, path, buffer, payload.mimeType);

    return { success: true, path: uploadedPath };
  } catch (error) {
    return ErrorService.handle(error, "uploadFileAction", null, false, "We couldn't upload the file. Please try again.");
  }
}

/**
 * Server Action: Issues a one-time signed UPLOAD token so the browser can send
 * the file straight to Supabase Storage.
 *
 * Use this instead of `uploadFileAction` for anything that may exceed ~700KB:
 * Server Action request bodies are capped at 1MB by Next.js (and ~4.5MB by most
 * serverless hosts), and base64 inflates files by ~33%. Exceeding the cap
 * surfaces in production only as an opaque "Server Components render" 500.
 */
export async function createSignedUploadUrlAction(payload: {
  bucket: string;
  path: string;
}): Promise<
  { success: true; path: string; token: string } | { success: false; error: string }
> {
  try {
    if (!(await getVerifiedAdminId())) {
      return { success: false, error: "You don't have permission to upload files. Please sign in as an admin." };
    }
    const { bucket, path } = StorageTargetSchema.parse(payload);

    const { data, error } = await supabaseServer.storage
      .from(bucket)
      .createSignedUploadUrl(path, { upsert: true });

    if (error || !data) {
      throw new Error(`Could not prepare upload: ${error?.message ?? "unknown error"}`);
    }

    return { success: true, path: data.path, token: data.token };
  } catch (error) {
    return ErrorService.handle(error, "createSignedUploadUrlAction", null, false, "We couldn't prepare the upload. Please try again.");
  }
}

/**
 * Server Action: Generates a signed download URL for a file (admin only).
 */
export async function getSignedUrlAction(payload: {
  bucket: string;
  path: string;
  expiresIn?: number;
}): Promise<{ success: true; signedUrl: string } | { success: false; error: string }> {
  try {
    if (!(await getVerifiedAdminId())) {
      return { success: false, error: NOT_ADMIN };
    }
    const { bucket, path } = StorageTargetSchema.parse(payload);
    // Cap link lifetime at 1 hour regardless of what the caller asks for.
    const expiresIn = Math.min(Math.max(Number(payload.expiresIn) || 3600, 60), 3600);

    const url = await StorageService.signedUrl(bucket, path, expiresIn);

    return { success: true, signedUrl: url };
  } catch (error) {
    return ErrorService.handle(error, "getSignedUrlAction", null, false, "We couldn't open this file. It may have been moved or deleted.");
  }
}

/**
 * Server Action: Deletes a file from a storage bucket.
 */
export async function deleteFileAction(payload: {
  bucket: string;
  path: string;
}) {
  try {
    if (!(await getVerifiedAdminId())) {
      return { success: false, error: "You don't have permission to delete files." };
    }
    const { bucket, path } = StorageTargetSchema.parse(payload);

    const deleted = await StorageService.delete(bucket, path);
    return { success: true, deleted };
  } catch (error) {
    return ErrorService.handle(error, "deleteFileAction", null, false, "We couldn't delete the file. Please try again.");
  }
}
