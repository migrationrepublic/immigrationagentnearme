import "server-only";
import { slugify, uniqueSlug } from "../core/slug";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";

/** Author profiles for E-E-A-T and Person schema (spec §7.6). */

export interface AuthorRow {
  id: string;
  display_name: string;
  slug: string;
  job_title: string | null;
  bio_short: string | null;
  credentials: { name?: string; issuedBy?: string }[];
  same_as: string[];
  active: boolean;
  user_id: string | null;
  published_count?: number;
}

export async function listAuthors(opts: { activeOnly?: boolean } = {}): Promise<AuthorRow[]> {
  let q = db().from("seo_authors").select("id, display_name, slug, job_title, bio_short, credentials, same_as, active, user_id").order("display_name");
  if (opts.activeOnly) q = q.eq("active", true);
  const rows = must(await q, "load the authors") as AuthorRow[];
  const pairs = ((await db().from("seo_post_authors").select("author_id, seo_posts!inner(status)").eq("role", "author").eq("seo_posts.status", "published")).data ?? []) as { author_id: string }[];
  const counts = new Map<string, number>();
  for (const p of pairs) counts.set(p.author_id, (counts.get(p.author_id) ?? 0) + 1);
  return rows.map((r) => ({ ...r, published_count: counts.get(r.id) ?? 0 }));
}

interface AuthorInput {
  display_name?: unknown;
  slug?: unknown;
  job_title?: unknown;
  bio_short?: unknown;
  credential?: unknown;
  credential_issuer?: unknown;
  same_as?: unknown;
  active?: unknown;
}

const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function validate(input: AuthorInput, creating: boolean) {
  const display = s(input.display_name, 200);
  const job = s(input.job_title, 200);
  const bio = s(input.bio_short, 600);
  if (creating || input.display_name !== undefined) if (!display) throw new SeoError(422, "validation_error", "Enter a display name.");
  if (creating || input.job_title !== undefined) if (!job) throw new SeoError(422, "validation_error", "Enter a professional job title.");
  if (bio && bio.length < 50) throw new SeoError(422, "validation_error", "The short bio must be 50 to 600 characters.");
  const sameAs = s(input.same_as, 2000);
  if (sameAs && !/^https?:\/\//i.test(sameAs)) throw new SeoError(422, "validation_error", "The profile URL must be a full http(s) URL.");
  return { display, job, bio, sameAs };
}

export async function createAuthor(input: AuthorInput, actor: SeoUser, meta?: RequestMeta): Promise<AuthorRow> {
  const v = validate(input, true);
  const base = slugify(s(input.slug, 200) || v.display) || "author";
  const slug = await uniqueSlug(base, async (c) => ((must(await db().from("seo_authors").select("id").eq("slug", c).limit(1), "check the slug") as unknown[]).length > 0));
  const credential = s(input.credential, 300);
  const row = {
    display_name: v.display,
    slug,
    job_title: v.job,
    bio_short: v.bio || null,
    credentials: credential ? [{ name: credential, issuedBy: s(input.credential_issuer, 300) || undefined }] : [],
    same_as: v.sameAs ? [v.sameAs] : [],
  };
  const saved = must(await db().from("seo_authors").insert(row).select("*").single(), "create the author") as AuthorRow;
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "author.create", entityType: "author", entityId: saved.id, afterState: row, meta });
  return saved;
}

export async function updateAuthor(id: string, input: AuthorInput, actor: SeoUser, meta?: RequestMeta): Promise<AuthorRow> {
  const before = mustFind(await db().from("seo_authors").select("*").eq("id", id).maybeSingle(), "load the author", "author") as AuthorRow;
  const v = validate(input, false);
  const patch: Record<string, unknown> = {};
  if (input.display_name !== undefined) patch.display_name = v.display;
  if (input.job_title !== undefined) patch.job_title = v.job;
  if (input.bio_short !== undefined) patch.bio_short = v.bio || null;
  if (input.credential !== undefined) {
    const c = s(input.credential, 300);
    patch.credentials = c ? [{ name: c, issuedBy: s(input.credential_issuer, 300) || undefined }] : [];
  }
  if (input.same_as !== undefined) patch.same_as = v.sameAs ? [v.sameAs] : [];
  if (typeof input.active === "boolean") patch.active = input.active;
  const saved = must(await db().from("seo_authors").update(patch).eq("id", id).select("*").single(), "update the author") as AuthorRow;
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "author.update", entityType: "author", entityId: id, beforeState: before, afterState: patch, meta });
  return saved;
}
