import "server-only";
import { db, must } from "./db";

/** Audit Log screen (spec §7.15): last N rows, optional action prefix filter. */

export interface AuditLogItem {
  id: number;
  created_at: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
}

export async function listAuditLogs(opts: { action?: string | null; limit?: number } = {}): Promise<AuditLogItem[]> {
  const limit = Math.min(Math.max(Number(opts.limit) || 100, 1), 500);
  let query = db()
    .from("seo_audit_logs")
    .select("id, created_at, actor_id, actor_role, action, entity_type, entity_id, before, after")
    .order("created_at", { ascending: false })
    .limit(limit);
  const action = (opts.action ?? "").trim();
  if (action) {
    // Prefix match ("post." lists every post action); escape LIKE wildcards.
    query = query.ilike("action", `${action.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  }
  const rows = must(await query, "load the audit log") as Omit<AuditLogItem, "actor_email">[];

  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x))];
  const emails = new Map<string, string>();
  if (actorIds.length) {
    const users = must(
      await db().from("seo_users").select("id, email").in("id", actorIds),
      "load the audit log"
    ) as { id: string; email: string }[];
    for (const u of users) emails.set(u.id, u.email);
  }
  return rows.map((r) => ({ ...r, actor_email: r.actor_id ? emails.get(r.actor_id) ?? null : null }));
}
