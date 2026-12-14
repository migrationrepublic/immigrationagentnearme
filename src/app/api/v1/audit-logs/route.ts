import { handler } from "@/modules/cms/services/api";
import { listAuditLogs } from "@/modules/cms/services/audit-log";

/** GET /api/v1/audit-logs?action=post.&limit=100 (audit.read) */
export const GET = handler("audit.read", async ({ req }) => {
  const url = new URL(req.url);
  return {
    items: await listAuditLogs({
      action: url.searchParams.get("action"),
      limit: Number(url.searchParams.get("limit")) || 100,
    }),
  };
});
