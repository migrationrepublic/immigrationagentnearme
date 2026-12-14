import "server-only";
import { NextResponse } from "next/server";
import { can, type Permission } from "../core/permissions";
import { getSeoAuthUncached, type SeoUser } from "./auth";
import { SeoError } from "./errors";
import { requestMeta, type RequestMeta } from "./audit";

/**
 * The single wrapper every /api/v1 route uses (spec §2, §3.3):
 * authenticate → same-origin check for writes → permission → run → map errors
 * to `{ error: 'snake_code', message: 'Plain sentence.', ...extra }`.
 */

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Same-origin rule for state-changing requests (spec §3.3 step 2). */
export function isSameOrigin(req: Request): boolean {
  if (!UNSAFE_METHODS.has(req.method.toUpperCase())) return true;
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim().toLowerCase();
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return !!host && new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return req.headers.get("sec-fetch-site") === "same-origin";
}

/** `"session"` = any signed-in SEO user; otherwise a specific permission. */
export type Requirement = Permission | "session";

export async function authenticateApiRequest(req: Request, requirement: Requirement): Promise<SeoUser> {
  const auth = await getSeoAuthUncached();
  if (!auth.user) {
    if (auth.reason === "signed_out") throw new SeoError(401, "unauthenticated", "Session expired. Please log in again.");
    if (auth.reason === "disabled") throw new SeoError(403, "account_disabled", "Your SEO Admin account is disabled.");
    throw new SeoError(403, "no_access", "Your account does not have access to SEO Admin.");
  }
  if (!isSameOrigin(req)) {
    throw new SeoError(403, "invalid_csrf_token", "Cross-site request rejected. Reload the page and try again.");
  }
  if (requirement !== "session" && !can(auth.user, requirement)) {
    throw new SeoError(403, "forbidden", `Permission '${requirement}' is required for this action.`);
  }
  return auth.user;
}

/** Reads a JSON body or throws 400 "invalid_json". An empty body reads as {}. */
export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  const text = await req.text();
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SeoError(400, "invalid_json", "The request body is not valid JSON.");
  }
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof SeoError) {
    return NextResponse.json(err.toJSON(), { status: err.status, headers: { "Cache-Control": "no-store" } });
  }
  console.error("[cms/api] unexpected error:", err);
  return NextResponse.json(
    { error: "server_error", message: "Something went wrong. Please try again." },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

export interface HandlerContext<P> {
  req: Request;
  user: SeoUser;
  params: P;
  meta: RequestMeta;
}

type RouteContext<P> = { params: Promise<P> };

/**
 * Wraps a route handler. The handler returns either a Response (passed through)
 * or plain data (sent as JSON, status 200 — or `{ status, body }` via json()).
 */
export function handler<P = Record<string, string>>(
  requirement: Requirement,
  fn: (ctx: HandlerContext<P>) => Promise<unknown>
) {
  return async (req: Request, context?: RouteContext<P>): Promise<Response> => {
    try {
      const user = await authenticateApiRequest(req, requirement);
      const params = (context?.params ? await context.params : {}) as P;
      const result = await fn({ req, user, params, meta: requestMeta(req) });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** JSON response with an explicit status (e.g. 201 Created). */
export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
