import "server-only";
import { BLOG_INDEX_PATH, categoryPath, tagPath } from "@/config/site";
import { slugify, uniqueSlug, isValidSlug } from "../core/slug";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";
import { saveRedirect } from "./redirects";
import { revalidateContent } from "./effects";

/** Categories and tags (spec §7.5). */

export type TaxKind = "category" | "tag";
const TABLE = { category: "seo_categories", tag: "seo_tags" } as const;
const JOIN = { category: ["seo_post_categories", "category_id"], tag: ["seo_post_tags", "tag_id"] } as const;
const pathFor = (kind: TaxKind, slug: string) => (kind === "category" ? categoryPath(slug) : tagPath(slug));

export interface Term {
  id: string;
  name: string;
  slug: string;
  description: string;
  parent_id?: string | null;
  seo_title: string | null;
  meta_description: string | null;
  robots_index: boolean | null;
  count: number;
}

export async function listTerms(kind: TaxKind): Promise<Term[]> {
  const cols = kind === "category" ? "id, name, slug, description, parent_id, seo_title, meta_description, robots_index" : "id, name, slug, description, seo_title, meta_description, robots_index";
  const terms = must(await db().from(TABLE[kind]).select(cols).order("name").limit(5000), `load the ${kind === "category" ? "categories" : "tags"}`) as unknown as Omit<Term, "count">[];
  const [joinTable, col] = JOIN[kind];
  const pairs = ((await db().from(joinTable).select(`${col}, seo_posts!inner(status)`).eq("seo_posts.status", "published").limit(50_000)).data ?? []) as unknown as Record<string, string>[];
  const counts = new Map<string, number>();
  for (const p of pairs) counts.set(p[col], (counts.get(p[col]) ?? 0) + 1);
  return terms.map((t) => ({ ...t, count: counts.get(t.id) ?? 0 }));
}

async function termSlug(kind: TaxKind, wanted: string, name: string, excludeId: string | null): Promise<string> {
  const base = slugify(wanted || name) || "term";
  return uniqueSlug(base, async (c) => {
    let q = db().from(TABLE[kind]).select("id").eq("slug", c).limit(1);
    if (excludeId) q = q.neq("id", excludeId);
    return ((must(await q, "check the slug") as unknown[]) ?? []).length > 0;
  });
}

interface TermInput {
  id?: unknown;
  name?: unknown;
  slug?: unknown;
  description?: unknown;
  parent_id?: unknown;
  seo_title?: unknown;
  meta_description?: unknown;
  robots_index?: unknown;
}

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);

export async function createTerm(kind: TaxKind, input: TermInput, actor: SeoUser, meta?: RequestMeta): Promise<Term> {
  const name = str(input.name, 200);
  if (!name) throw new SeoError(422, "validation_error", "Enter a name.");
  const wanted = str(input.slug, 200) ?? "";
  if (wanted && !isValidSlug(slugify(wanted))) throw new SeoError(422, "validation_error", "The slug can only contain letters, numbers and hyphens.");
  const row: Record<string, unknown> = { name, slug: await termSlug(kind, wanted, name, null), description: str(input.description, 5000) ?? "" };
  if (kind === "category" && typeof input.parent_id === "string" && input.parent_id) row.parent_id = input.parent_id;
  const saved = must(await db().from(TABLE[kind]).insert(row).select("*").single(), `create the ${kind}`) as Term;
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: `${kind}.create`, entityType: kind, entityId: saved.id, afterState: row, meta });
  return { ...saved, count: 0 };
}

export async function updateTerm(kind: TaxKind, id: string, input: TermInput, actor: SeoUser, meta?: RequestMeta): Promise<Term> {
  const before = mustFind(await db().from(TABLE[kind]).select("*").eq("id", id).maybeSingle(), `load the ${kind}`, kind) as Term;
  const patch: Record<string, unknown> = {};
  const name = str(input.name, 200);
  if (name !== undefined) {
    if (!name) throw new SeoError(422, "validation_error", "Enter a name.");
    patch.name = name;
  }
  const slugIn = str(input.slug, 200);
  if (slugIn !== undefined && slugify(slugIn) !== before.slug) patch.slug = await termSlug(kind, slugIn, name ?? before.name, id);
  if (input.description !== undefined) patch.description = str(input.description, 5000) ?? "";
  if (kind === "category") {
    if (input.parent_id !== undefined) {
      const parent = typeof input.parent_id === "string" && input.parent_id ? input.parent_id : null;
      if (parent === id) throw new SeoError(422, "validation_error", "A category cannot be its own parent.");
      patch.parent_id = parent;
    }
    if (input.seo_title !== undefined) patch.seo_title = str(input.seo_title, 300) || null;
    if (input.meta_description !== undefined) patch.meta_description = str(input.meta_description, 1000) || null;
    if (typeof input.robots_index === "boolean") patch.robots_index = input.robots_index;
  }
  const saved = must(await db().from(TABLE[kind]).update(patch).eq("id", id).select("*").single(), `update the ${kind}`) as Term;
  if (patch.slug && patch.slug !== before.slug) {
    await saveRedirect({ source_path: pathFor(kind, before.slug), target_url: pathFor(kind, String(patch.slug)), http_code: 301, notes: `Automatic redirect: ${kind} slug changed` }, actor, meta, { auto: true });
  }
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: `${kind}.update`, entityType: kind, entityId: id, beforeState: before, afterState: patch, meta });
  revalidateContent();
  return { ...saved, count: 0 };
}

export async function deleteTerm(kind: TaxKind, id: string, actor: SeoUser, meta?: RequestMeta): Promise<void> {
  const before = mustFind(await db().from(TABLE[kind]).select("*").eq("id", id).maybeSingle(), `load the ${kind}`, kind) as Term;
  if (kind === "category") {
    if (before.slug === "uncategorized") throw new SeoError(422, "validation_error", "The default category cannot be deleted.");
    const fallback = ((await db().from("seo_categories").select("id").eq("slug", "uncategorized").maybeSingle()).data as { id: string } | null)?.id ?? null;
    const postIds = (((await db().from("seo_post_categories").select("post_id").eq("category_id", id)).data ?? []) as { post_id: string }[]).map((r) => r.post_id);
    if (postIds.length) {
      const others = (((await db().from("seo_post_categories").select("post_id, category_id").in("post_id", postIds).neq("category_id", id)).data ?? []) as { post_id: string; category_id: string }[]);
      const hasOther = new Set(others.map((o) => o.post_id));
      const onlyHere = postIds.filter((p) => !hasOther.has(p));
      if (fallback && onlyHere.length) await db().from("seo_post_categories").insert(onlyHere.map((post_id) => ({ post_id, category_id: fallback })));
      for (const pid of postIds) {
        const next = others.find((o) => o.post_id === pid)?.category_id ?? fallback;
        await db().from("seo_posts").update({ primary_category_id: next }).eq("id", pid).eq("primary_category_id", id);
      }
    }
  }
  must(await db().from(TABLE[kind]).delete().eq("id", id), `delete the ${kind}`);
  if (kind === "category") {
    await saveRedirect({ source_path: categoryPath(before.slug), target_url: BLOG_INDEX_PATH, http_code: 301, notes: "Automatic redirect: category deleted" }, actor, meta, { auto: true });
  }
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: `${kind}.delete`, entityType: kind, entityId: id, beforeState: before, meta });
  revalidateContent();
}
