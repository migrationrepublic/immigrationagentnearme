import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { safeEqual } from "@/modules/cms/services/crypto";
import { runSeoScheduler } from "@/modules/cms/services/jobs";

/** GET /api/cron/seo-scheduler — Authorization: Bearer {CRON_SECRET} (or ?secret= for manual runs). */
export async function GET(req: Request): Promise<Response> {
  const secret = env.CRON_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ error: "not_configured", message: "Set CRON_SECRET (16+ characters)." }, { status: 503 });
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(req.url).searchParams.get("secret") ?? "";
  if (!safeEqual(given, secret)) return NextResponse.json({ error: "unauthorized", message: "Invalid cron secret." }, { status: 401 });
  return NextResponse.json(await runSeoScheduler(), { headers: { "cache-control": "no-store" } });
}
