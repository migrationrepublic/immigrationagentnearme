import type { Metadata } from "next";
import { can } from "@/modules/cms/core/permissions";
import { scoreBand, type PostStatus } from "@/modules/cms/core/types";
import { db } from "@/modules/cms/services/db";
import { filtersFromSearch, listCounts, listPosts } from "@/modules/cms/services/post-list";
import { backfillMissing } from "@/modules/cms/services/scoring-store";
import { listTerms } from "@/modules/cms/services/taxonomy";
import { seoPageUser } from "@/modules/cms/services/page-auth";
import { BulkToolbar, SelectAll } from "@/components/seo-admin/BulkToolbar";
import { PostRowActions } from "@/components/seo-admin/PostRowActions";
import { monthLabel } from "@/components/seo-admin/format";
import { ScoreBadge } from "@/components/seo-admin/ui";

export const metadata: Metadata = { title: "Posts" };

type SP = Record<string, string | undefined>;

const SEO_FILTERS: [string, string][] = [
  ["", "Rank Math"],
  ["score:80-100", "SEO Score: Good (80–100)"],
  ["score:60-79", "SEO Score: Good / Needs Improvement (60–79)"],
  ["score:0-59", "SEO Score: Poor (below 60)"],
  ["score:not_analyzed", "SEO Score: No Data"],
  ["noindex", "Noindex posts"],
  ["missing:focus_keyword", "Missing focus keyword"],
  ["missing:meta_description", "Missing meta description"],
  ["missing:featured_image", "Missing featured image"],
  ["orphans", "Orphan posts"],
];

const SUFFIX: Partial<Record<PostStatus, string>> = { draft: "Draft", pending_review: "Pending", scheduled: "Scheduled", unpublished: "Unpublished" };

function qs(base: SP, patch: SP): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await seoPageUser("/seo-admin/blog");
  const f = filtersFromSearch(sp);
  const typeRow = ((await db().from("seo_post_types").select("id, singular, plural").eq("id", f.postType).maybeSingle()).data ?? { id: f.postType, singular: "Post", plural: "Posts" }) as {
    id: string;
    singular: string;
    plural: string;
  };

  const [firstList, counts] = await Promise.all([listPosts(f, user), listCounts(f.postType, user)]);
  let list = firstList;
  // Keep the list's score identical to the editor's: refresh stale/missing scores first (spec §7.3).
  if (await backfillMissing(list.items.map((p: { id: string }) => p.id)).catch(() => 0)) list = await listPosts(f, user);
  const categories = await listTerms("category");

  const typeParam = f.postType === "post" ? undefined : f.postType;
  const base: SP = { post_type: typeParam };
  const current: SP = {
    post_type: typeParam,
    status: sp.status,
    mine: sp.mine,
    pillar: sp.pillar,
    q: sp.q,
    m: sp.m,
    category_id: sp.category_id,
    tag_id: sp.tag_id,
    author_id: sp.author_id,
    seo: sp.seo,
    score_band: sp.score_band,
    missing: sp.missing,
    robots_index: sp.robots_index,
    orphans: sp.orphans,
    orderby: sp.orderby,
    order: sp.order,
  };
  const trashView = f.status === "trashed";
  const views: { key: string; label: string; n: number; href: string; active: boolean; hideZero?: boolean }[] = [
    { key: "all", label: "All", n: counts.all, href: `/seo-admin/blog${qs(base, {})}`, active: !f.status && !f.mine && !f.pillar },
    { key: "mine", label: "Mine", n: counts.mine, href: `/seo-admin/blog${qs(base, { mine: "1" })}`, active: !!f.mine },
    { key: "published", label: "Published", n: counts.byStatus.published, href: `/seo-admin/blog${qs(base, { status: "published" })}`, active: f.status === "published" },
    { key: "draft", label: "Drafts", n: counts.byStatus.draft, href: `/seo-admin/blog${qs(base, { status: "draft" })}`, active: f.status === "draft" },
    { key: "pending", label: "Pending", n: counts.byStatus.pending_review, href: `/seo-admin/blog${qs(base, { status: "pending_review" })}`, active: f.status === "pending_review", hideZero: true },
    { key: "scheduled", label: "Scheduled", n: counts.byStatus.scheduled, href: `/seo-admin/blog${qs(base, { status: "scheduled" })}`, active: f.status === "scheduled", hideZero: true },
    { key: "unpublished", label: "Unpublished", n: counts.byStatus.unpublished, href: `/seo-admin/blog${qs(base, { status: "unpublished" })}`, active: f.status === "unpublished", hideZero: true },
    { key: "pillar", label: "Pillar Content", n: counts.pillar, href: `/seo-admin/blog${qs(base, { pillar: "1" })}`, active: !!f.pillar },
    { key: "trash", label: "Trash", n: counts.byStatus.trashed, href: `/seo-admin/blog${qs(base, { status: "trashed" })}`, active: trashView, hideZero: true },
  ];

  const sortDir = f.orderby === "title" && f.order === "asc" ? "desc" : "asc";
  const titleSortHref = `/seo-admin/blog${qs(current, { orderby: "title", order: sortDir, paged: undefined })}`;
  const editHref = (id: string) => `/seo-admin/blog/${id}${typeParam ? `?post_type=${typeParam}` : ""}`;

  const pager = (pos: "top" | "bottom") => (
    <div className="tablenav-pages">
      <span>
        {list.total} item{list.total === 1 ? "" : "s"}
      </span>
      {list.pages > 1 && (
        <>
          <PageLink href={`/seo-admin/blog${qs(current, { paged: "1" })}`} label="«" disabled={list.page <= 1} aria="First page" />
          <PageLink href={`/seo-admin/blog${qs(current, { paged: String(list.page - 1) })}`} label="‹" disabled={list.page <= 1} aria="Previous page" />
          <form method="get" action="/seo-admin/blog" className="sa-row" style={{ gap: 4 }}>
            {Object.entries(current).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
            <label className="sa-sr" htmlFor={`paged-${pos}`}>
              Current page
            </label>
            <input id={`paged-${pos}`} type="text" name="paged" defaultValue={list.page} size={2} />
            <span>of {list.pages}</span>
          </form>
          <PageLink href={`/seo-admin/blog${qs(current, { paged: String(list.page + 1) })}`} label="›" disabled={list.page >= list.pages} aria="Next page" />
          <PageLink href={`/seo-admin/blog${qs(current, { paged: String(list.pages) })}`} label="»" disabled={list.page >= list.pages} aria="Last page" />
        </>
      )}
    </div>
  );

  const head = (
    <tr>
      <td className="check-column">
        <SelectAll />
      </td>
      <th scope="col" className="sortable">
        <a href={titleSortHref}>
          Title
          <span className="sa-sort" aria-hidden="true">
            <span className={f.orderby === "title" && f.order === "asc" ? "on" : ""}>▲</span>
            <span className={f.orderby === "title" && f.order !== "asc" ? "on" : ""}>▼</span>
          </span>
        </a>
      </th>
      <th scope="col" style={{ width: "16%" }}>
        Author
      </th>
      <th scope="col" style={{ width: "16%" }}>
        Categories
      </th>
      <th scope="col" className="sa-seo-col" style={{ width: "26%" }}>
        SEO Details
      </th>
    </tr>
  );

  return (
    <>
      <h1 className="wp-heading-inline">{typeRow.plural}</h1>
      <a className="page-title-action" href={`/seo-admin/blog/new${typeParam ? `?post_type=${typeParam}` : ""}`}>
        Add {typeRow.singular}
      </a>
      <hr className="wp-header-end" />

      <div className="sa-toprow">
        <ul className="subsubsub">
          {views
            .filter((v) => !(v.hideZero && v.n === 0))
            .map((v) => (
              <li key={v.key}>
                <a href={v.href} className={v.active ? "current" : undefined} aria-current={v.active ? "page" : undefined}>
                  {v.label} <span className="count">({v.n})</span>
                </a>
              </li>
            ))}
        </ul>
        <form method="get" action="/seo-admin/blog" className="search-box" role="search">
          {(["post_type", "status", "mine", "pillar"] as const).map((k) => (current[k] ? <input key={k} type="hidden" name={k} value={current[k]} /> : null))}
          <label className="sa-sr" htmlFor="post-search-input">
            Search {typeRow.plural}
          </label>
          <input id="post-search-input" type="search" name="q" defaultValue={sp.q ?? ""} />
          <button type="submit" className="button">
            Search {typeRow.plural}
          </button>
        </form>
      </div>

      <div className="tablenav">
        <BulkToolbar permissions={[...user.permissions]} trashView={trashView} position="top" />
        <form method="get" action="/seo-admin/blog" className="sa-row">
          {(["post_type", "status", "mine", "pillar", "q"] as const).map((k) => (current[k] ? <input key={k} type="hidden" name={k} value={current[k]} /> : null))}
          <label className="sa-sr" htmlFor="filter-by-date">
            Filter by date
          </label>
          <select id="filter-by-date" name="m" defaultValue={sp.m ?? ""}>
            <option value="">All dates</option>
            {counts.months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
          <label className="sa-sr" htmlFor="filter-by-category">
            Filter by category
          </label>
          <select id="filter-by-category" name="category_id" defaultValue={sp.category_id ?? ""}>
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parent_id ? "— " : ""}
                {c.name}
              </option>
            ))}
          </select>
          <label className="sa-sr" htmlFor="filter-by-seo">
            Filter by SEO
          </label>
          <select id="filter-by-seo" name="seo" defaultValue={sp.seo ?? ""}>
            {SEO_FILTERS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <button type="submit" className="button">
            Filter
          </button>
        </form>
        {pager("top")}
      </div>

      <div className="sa-table-scroll">
        <table className="widefat sa-fixed striped">
          <thead>{head}</thead>
          <tbody>
            {list.items.length === 0 ? (
              <tr>
                <td colSpan={5}>No posts found.</td>
              </tr>
            ) : (
              list.items.map(
                (p: {
                  id: string;
                  title: string;
                  status: PostStatus;
                  url: string;
                  focus_keyword: string | null;
                  article_type: string | null;
                  seo_score: number | null;
                  links_internal: number;
                  links_external: number;
                  links_incoming: number;
                  authors: { id: string; name: string }[];
                  categories: { id: string; name: string }[];
                }) => (
                  <tr key={p.id}>
                    <th scope="row" className="check-column">
                      <label className="sa-sr" htmlFor={`cb-${p.id}`}>
                        Select {p.title}
                      </label>
                      <input id={`cb-${p.id}`} type="checkbox" name="sel" value={p.id} />
                    </th>
                    <td className="column-title">
                      <strong>
                        {p.status === "trashed" ? (
                          <span>{p.title || "(no title)"}</span>
                        ) : (
                          <a href={editHref(p.id)}>{p.title || "(no title)"}</a>
                        )}
                        {SUFFIX[p.status] && <span className="post-state"> — {SUFFIX[p.status]}</span>}
                      </strong>
                      <PostRowActions
                        id={p.id}
                        title={p.title}
                        status={p.status}
                        url={p.url}
                        editHref={editHref(p.id)}
                        canTrash={can(user, "post.delete")}
                        canDeletePermanent={can(user, "post.delete_permanent")}
                      />
                    </td>
                    <td>
                      {p.authors.length
                        ? p.authors.map((a, i) => (
                            <span key={a.id}>
                              {i > 0 && ", "}
                              <a href={`/seo-admin/blog${qs(base, { author_id: a.id })}`}>{a.name}</a>
                            </span>
                          ))
                        : "—"}
                    </td>
                    <td>
                      {p.categories.length
                        ? p.categories.map((c, i) => (
                            <span key={c.id}>
                              {i > 0 && ", "}
                              <a href={`/seo-admin/blog${qs(base, { category_id: c.id })}`}>{c.name}</a>
                            </span>
                          ))
                        : "—"}
                    </td>
                    <td className="sa-seo-details">
                      <div>
                        <ScoreBadge score={p.seo_score} title={scoreBand(p.seo_score) === "none" ? "Not analysed yet" : undefined} />
                      </div>
                      <div>
                        <strong>Keyword:</strong> {p.focus_keyword ? p.focus_keyword : <span className="sa-muted">Not set</span>}
                      </div>
                      <div>
                        <strong>Schema:</strong> Article ({p.article_type || "BlogPosting"})
                      </div>
                      <div>
                        <strong>Links:</strong>{" "}
                        <span title="Internal links">🔗 {p.links_internal ?? 0}</span> | <span title="External links">↗ {p.links_external ?? 0}</span> |{" "}
                        <span title="Incoming internal links">↩ {p.links_incoming ?? 0}</span>
                      </div>
                    </td>
                  </tr>
                )
              )
            )}
          </tbody>
          <tfoot>{head}</tfoot>
        </table>
      </div>

      <div className="tablenav">
        <BulkToolbar permissions={[...user.permissions]} trashView={trashView} position="bottom" />
        {pager("bottom")}
      </div>
      <p>
        <a href={`/api/v1/posts/export${qs(current, { orderby: undefined, order: undefined })}`}>Export CSV</a>
      </p>
    </>
  );
}

function PageLink({ href, label, disabled, aria }: { href: string; label: string; disabled: boolean; aria: string }) {
  return disabled ? (
    <span className="button" aria-disabled="true" aria-label={aria}>
      {label}
    </span>
  ) : (
    <a className="button" href={href} aria-label={aria}>
      {label}
    </a>
  );
}
