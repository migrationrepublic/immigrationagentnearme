import "server-only";
import { SITE_URL } from "@/config/site";
import { POST_STATUSES, type PostStatus } from "../core/types";
import { db, must } from "./db";
import type { SeoUser } from "./auth";

/** Posts list with WordPress views, filters and the Rank Math SEO column (spec §7.3). */

export const PER_PAGE = 20;

export interface ListFilters {
  postType: string;
  status?: string | null;
  mine?: boolean;
  pillar?: boolean;
  q?: string | null;
  m?: string | null;
  categoryId?: string | null;
  tagId?: string | null;
  authorId?: string | null;
  seo?: string | null;
  scoreBand?: string | null;
  missing?: string | null;
  robotsIndex?: string | null;
  orphans?: boolean;
  orderby?: string | null;
  order?: string | null;
  paged?: number;
}

export function filtersFromSearch(sp: URLSearchParams | Record<string, string | undefined>): ListFilters {
  const get = (k: string) => (sp instanceof URLSearchParams ? sp.get(k) : sp[k] ?? null) ?? null;
  return {
    postType: get("post_type") || "post",
    status: get("status"),
    mine: get("mine") === "1",
    pillar: get("pillar") === "1",
    q: get("q") ?? get("search"),
    m: get("m"),
    categoryId: get("category_id"),
    tagId: get("tag_id"),
    authorId: get("author_id"),
    seo: get("seo"),
    scoreBand: get("score_band"),
    missing: get("missing"),
    robotsIndex: get("robots_index"),
    orphans: get("orphans") === "true" || get("orphans") === "1",
    orderby: get("orderby"),
    order: get("order"),
    paged: Math.max(1, Number(get("paged")) || 1),
  };
}

async function idsFrom(table: string, col: string, value: string): Promise<string[]> {
  const rows = must(await db().from(table).select("post_id").eq(col, value), "filter the posts") as { post_id: string }[];
  return rows.map((r) => r.post_id);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Returns the builder wrapped in `{ q }`: a Supabase builder is thenable, so
 * returning it bare from an async function would make `await` RUN the query
 * and hand back `{ data, error }` instead of the builder.
 */
async function buildQuery(f: ListFilters, user: SeoUser, columns: string, opts: { count?: boolean } = {}): Promise<{ q: any }> {
  let q: any = db().from("seo_post_list").select(columns, opts.count ? { count: "exact" } : undefined).eq("post_type", f.postType);
  if (f.status && (POST_STATUSES as readonly string[]).includes(f.status)) q = q.eq("status", f.status);
  else q = q.neq("status", "trashed");
  if (f.mine) q = q.eq("created_by", user.id);
  if (f.pillar) q = q.eq("is_cornerstone", true);
  const term = (f.q ?? "").trim().replace(/[%_,()\\]/g, " ");
  if (term) q = q.or(`title.ilike.%${term}%,slug.ilike.%${term}%,focus_keyword.ilike.%${term}%`);
  if (f.m && /^\d{4}-\d{2}$/.test(f.m)) q = q.eq("month", f.m);
  const restrict: string[][] = [];
  if (f.categoryId) restrict.push(await idsFrom("seo_post_categories", "category_id", f.categoryId));
  if (f.tagId) restrict.push(await idsFrom("seo_post_tags", "tag_id", f.tagId));
  if (f.authorId) restrict.push(await idsFrom("seo_post_authors", "author_id", f.authorId));
  if (restrict.length) {
    const ids = restrict.reduce((a, b) => a.filter((x) => b.includes(x)));
    q = q.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  // Rank Math select (seo=…) and the dashboard's long-form params
  const seo = f.seo ?? "";
  const band = f.scoreBand ?? (seo === "score:80-100" ? "good" : seo === "score:60-79" ? "ok" : seo === "score:0-59" ? "poor" : seo === "score:not_analyzed" ? "none" : null);
  if (band === "good") q = q.gte("seo_score", 80);
  if (band === "ok") q = q.gte("seo_score", 60).lt("seo_score", 80);
  if (band === "poor") q = q.lt("seo_score", 60);
  if (band === "none") q = q.is("seo_score", null);
  const missing = f.missing ?? (seo.startsWith("missing:") ? seo.slice(8) : null);
  if (missing === "focus_keyword") q = q.or("focus_keyword.is.null,focus_keyword.eq.");
  if (missing === "meta_description") q = q.or("meta_description_raw.is.null,meta_description_raw.eq.");
  if (missing === "featured_image") q = q.is("featured_media_id", null);
  if (f.robotsIndex === "false" || seo === "noindex") q = q.eq("robots_index", false);
  if (f.orphans || seo === "orphans") q = q.eq("status", "published").eq("links_incoming", 0);
  return { q };
}

export async function listPosts(f: ListFilters, user: SeoUser) {
  const cols = "id, post_type, status, title, slug, legacy_path, created_at, created_by, published_at, modified_at, scheduled_at, focus_keyword, robots_index, article_type, seo_score, score_version, links_internal, links_external, links_incoming, featured_media_id";
  let { q } = await buildQuery(f, user, cols, { count: true });
  const asc = f.order === "asc";
  q = f.orderby === "title" ? q.order("title", { ascending: asc }) : q.order("created_at", { ascending: false });
  const from = ((f.paged ?? 1) - 1) * PER_PAGE;
  const { data, count, error } = await q.range(from, from + PER_PAGE - 1);
  if (error && error.code !== "PGRST103") must({ data: null, error }, "load the posts");
  const rows = (error ? [] : data ?? []) as any[];
  const ids = rows.map((r) => r.id);

  const [authorsRes, catsRes] = await Promise.all([
    ids.length ? db().from("seo_post_authors").select("post_id, position, seo_authors(id, display_name)").in("post_id", ids).eq("role", "author") : Promise.resolve({ data: [] }),
    ids.length ? db().from("seo_post_categories").select("post_id, seo_categories(id, name)").in("post_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const authorsBy = new Map<string, { id: string; name: string }[]>();
  for (const a of (authorsRes.data ?? []) as any[]) if (a.seo_authors) (authorsBy.get(a.post_id) ?? authorsBy.set(a.post_id, []).get(a.post_id)!).push({ id: a.seo_authors.id, name: a.seo_authors.display_name });
  const catsBy = new Map<string, { id: string; name: string }[]>();
  for (const c of (catsRes.data ?? []) as any[]) if (c.seo_categories) (catsBy.get(c.post_id) ?? catsBy.set(c.post_id, []).get(c.post_id)!).push({ id: c.seo_categories.id, name: c.seo_categories.name });

  return {
    items: rows.map((r) => ({
      ...r,
      url: SITE_URL + (r.legacy_path ?? `/${r.slug}/`),
      authors: authorsBy.get(r.id) ?? [],
      categories: catsBy.get(r.id) ?? [],
    })),
    total: count ?? 0,
    pages: Math.max(1, Math.ceil((count ?? 0) / PER_PAGE)),
    page: f.paged ?? 1,
  };
}

export async function listCounts(postType: string, user: SeoUser) {
  const count = async (fn: (q: any) => any) => {
    const { count: n } = await fn(db().from("seo_post_list").select("id", { count: "exact", head: true }).eq("post_type", postType));
    return n ?? 0;
  };
  const statuses = await Promise.all(POST_STATUSES.map((s) => count((q) => q.eq("status", s))));
  const byStatus = Object.fromEntries(POST_STATUSES.map((s, i) => [s, statuses[i]])) as Record<PostStatus, number>;
  const [mine, pillar] = await Promise.all([
    count((q) => q.neq("status", "trashed").eq("created_by", user.id)),
    count((q) => q.neq("status", "trashed").eq("is_cornerstone", true)),
  ]);
  const all = POST_STATUSES.filter((s) => s !== "trashed").reduce((n, s) => n + byStatus[s], 0);
  const monthsRows = ((await db().from("seo_post_list").select("month").eq("post_type", postType).neq("status", "trashed").limit(10000)).data ?? []) as { month: string }[];
  const months = [...new Set(monthsRows.map((r) => r.month))].sort().reverse();
  return { all, mine, pillar, byStatus, months };
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // spreadsheet formula injection guard
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function exportCsv(f: ListFilters, user: SeoUser): Promise<string> {
  const { q } = await buildQuery(f, user, "id, post_type, status, title, slug, legacy_path, published_at, modified_at, focus_keyword, robots_index, seo_score, links_internal, links_external, links_incoming");
  const { data } = await q.order("created_at", { ascending: false }).limit(5000);
  const header = ["ID", "Type", "Status", "Title", "URL", "Published", "Modified", "Focus keyword", "Index", "SEO score", "Internal links", "External links", "Incoming links"];
  const lines = ((data ?? []) as any[]).map((r) =>
    [r.id, r.post_type, r.status, r.title, SITE_URL + (r.legacy_path ?? `/${r.slug}/`), r.published_at, r.modified_at, r.focus_keyword, r.robots_index ? "index" : "noindex", r.seo_score ?? "", r.links_internal, r.links_external, r.links_incoming]
      .map(csvCell)
      .join(",")
  );
  return [header.join(","), ...lines].join("\n");
}
/* eslint-enable @typescript-eslint/no-explicit-any */
