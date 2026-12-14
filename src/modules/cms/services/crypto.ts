import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/config/env";
import { SeoError } from "./errors";

/**
 * Secrets at rest and signed tokens (spec §4, §7.3.1, §16).
 * - AES-256-GCM, key = sha256(SEO_ENCRYPTION_KEY), payload "iv.tag.data" (base64).
 * - HMAC-SHA256 for bulk-action tokens; compared in constant time.
 */

function encryptionKey(): Buffer {
  const secret = env.SEO_ENCRYPTION_KEY;
  if (!secret || secret.length < 16) {
    throw new SeoError(
      500,
      "encryption_not_configured",
      "Encryption is not set up. Set SEO_ENCRYPTION_KEY (at least 16 characters) and redeploy."
    );
  }
  return createHash("sha256").update(secret).digest();
}

export function encryptString(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, data].map((b) => b.toString("base64")).join(".");
}

export function decryptString(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) throw new SeoError(500, "decryption_failed", "Stored credentials could not be read. Reconnect the integration.");
  const [iv, tag, data] = parts.map((p) => Buffer.from(p, "base64"));
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch (err) {
    if (err instanceof SeoError) throw err;
    throw new SeoError(500, "decryption_failed", "Stored credentials could not be read. Reconnect the integration.");
  }
}

export const encryptJson = (value: unknown) => encryptString(JSON.stringify(value));
export const decryptJson = <T>(payload: string): T => JSON.parse(decryptString(payload)) as T;

/**
 * Secret for signing tokens. Uses SEO_ENCRYPTION_KEY when set; otherwise a key
 * derived from the service-role key, so signing works before encryption is
 * configured without ever exposing a usable secret.
 */
function signingSecret(): string {
  return env.SEO_ENCRYPTION_KEY ?? createHash("sha256").update(`seo-sign:${env.SUPABASE_SERVICE_ROLE_KEY}`).digest("hex");
}

export function hmacSign(data: string): string {
  return createHmac("sha256", signingSecret()).update(data).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Hash used for duplicate-title / duplicate-description detection. */
export function textHash(value: string): string {
  return sha256Hex(value.trim().replace(/\s+/g, " ").toLowerCase());
}
