import "server-only";
import { supabaseServer } from "@/lib/supabase/admin";
import { SeoError } from "./errors";

/**
 * The only place the CMS reaches the database (spec §2). One service-role
 * client for the whole process. Every caller authorizes first.
 */
export function db() {
  return supabaseServer;
}

export const MIGRATION_FILE = "supabase/migrations/20261128000000_seo_cms.sql";

interface PgLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

/** Turns a database error into a plain SeoError (logged in full on the server). */
export function toSeoError(error: PgLikeError, what: string): SeoError {
  const code = error.code ?? "";
  const msg = error.message ?? "";
  if (code === "42P01" || code === "PGRST205" || /relation .* does not exist|could not find the table/i.test(msg)) {
    return new SeoError(
      503,
      "migration_required",
      `The SEO database tables are missing. Run the SEO migration (${MIGRATION_FILE}) and try again.`
    );
  }
  if (code === "23505") return new SeoError(409, "conflict", "That value is already in use.");
  if (code === "23503") return new SeoError(409, "conflict", "This item is linked to other records, so it can't be changed right now.");
  if (code === "23514" || code === "22P02") return new SeoError(422, "validation_error", "Some of the values are not valid.");
  console.error(`[cms/db] Could not ${what}:`, error);
  return new SeoError(500, "database_error", `We couldn't ${what}. Please try again.`);
}

/**
 * Unwraps a Supabase result: returns the data, or throws a plain SeoError.
 * `what` completes the sentence "We couldn't …" ("load the posts").
 */
export function must<T>(result: { data: T; error: PgLikeError | null }, what: string): T {
  if (result.error) throw toSeoError(result.error, what);
  return result.data;
}

/** Like must(), but a missing single row becomes a 404. */
export function mustFind<T>(result: { data: T | null; error: PgLikeError | null }, what: string, noun = "item"): T {
  const data = must(result, what);
  if (data === null || data === undefined) throw new SeoError(404, "not_found", `That ${noun} does not exist.`);
  return data;
}
