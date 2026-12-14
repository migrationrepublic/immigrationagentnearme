import "server-only";
import { createHash } from "node:crypto";
import { env } from "@/config/env";
import { db } from "./db";

/**
 * Append-only audit log (spec §16). A database trigger refuses UPDATE/DELETE.
 * logAudit() never throws: a failed write is logged, the main action goes on.
 */

const SECRET_KEYS = new Set([
  "password", "password_hash", "mfa_secret_enc", "encrypted_payload", "token", "csrf_token",
  "authorization", "secret", "api_key", "key", "access_token", "refresh_token",
]);

function isSecretKey(key: string): boolean {
  const k = key.toLowerCase();
  return SECRET_KEYS.has(k) || k.includes("secret") || k.includes("password");
}

/** Recursively replaces secret-looking keys with "[REDACTED]". */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 20) return "[TRUNCATED]";
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSecretKey(k) ? "[REDACTED]" : redactSecrets(v, depth + 1);
    }
    return out;
  }
  return value;
}

/** Salted sha256 of the IP — the raw IP is never stored. */
export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const salt = env.SEO_ENCRYPTION_KEY ?? "seo-audit-v1";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export function requestMeta(req: Request): RequestMeta {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
  const ua = req.headers.get("user-agent");
  return { ip, userAgent: ua ? ua.slice(0, 500) : null };
}

export interface AuditEntry {
  actorId: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: unknown;
  afterState?: unknown;
  meta?: RequestMeta;
}

export async function logAudit(entry: AuditEntry): Promise<void> {
  try {
    const { error } = await db()
      .from("seo_audit_logs")
      .insert({
        actor_id: entry.actorId,
        actor_role: entry.actorRole ?? null,
        action: entry.action,
        entity_type: entry.entityType,
        entity_id: entry.entityId ?? null,
        before: entry.beforeState === undefined ? null : redactSecrets(entry.beforeState),
        after: entry.afterState === undefined ? null : redactSecrets(entry.afterState),
        ip_hash: hashIp(entry.meta?.ip),
        user_agent: entry.meta?.userAgent ?? null,
      });
    if (error) console.error("[cms/audit] write failed:", entry.action, error);
  } catch (err) {
    console.error("[cms/audit] write failed:", entry.action, err);
  }
}
