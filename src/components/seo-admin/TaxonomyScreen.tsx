"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorText } from "./api-client";
import { ConfirmModal, Loading, PageHeader, StatusNotice } from "./ui";

/** WordPress term screen for categories and tags (spec §7.5). */

interface Term {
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
type Kind = "category" | "tag";
type SortKey = "name" | "description" | "slug" | "count";

export function TaxonomyScreen({ kind, siteUrl, canManage }: { kind: Kind; siteUrl: string; canManage: boolean }) {
  const isCat = kind === "category";
  const plural = isCat ? "Categories" : "Tags";
  const singular = isCat ? "Category" : "Tag";
  const endpoint = isCat ? "categories" : "tags";
  const [items, setItems] = useState<Term[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "name", asc: true });
  const [form, setForm] = useState({ name: "", slug: "", parent_id: "", description: "" });
  const [editing, setEditing] = useState<{ id: string; quick: boolean; draft: Partial<Term> & { parent_id?: string | null } } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState("");

  const load = useCallback(async () => {
    const r = await api<{ items: Term[] }>(endpoint);
    if (!r.ok) return setMsg(errorText(r.message));
    setItems(r.data.items);
  }, [endpoint]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  const byId = useMemo(() => new Map((items ?? []).map((t) => [t.id, t])), [items]);
  const depth = useCallback(
    (t: Term) => {
      let d = 0;
      let p = t.parent_id ? byId.get(t.parent_id) : undefined;
      while (p && d < 10) {
        d++;
        p = p.parent_id ? byId.get(p.parent_id) : undefined;
      }
      return d;
    },
    [byId]
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (items ?? []).filter((t) => !needle || t.name.toLowerCase().includes(needle) || t.slug.includes(needle));
    return [...list].sort((a, b) => {
      const av = a[sort.key] ?? "";
      const bv = b[sort.key] ?? "";
      const c = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sort.asc ? c : -c;
    });
  }, [items, q, sort]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setMsg("Error: Enter a name.");
    setBusy(true);
    const r = await api(endpoint, { body: { name: form.name, slug: form.slug || undefined, description: form.description, ...(isCat ? { parent_id: form.parent_id || null } : {}) } });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setForm({ name: "", slug: "", parent_id: "", description: "" });
    setMsg(`${singular} added.`);
    void load();
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    const r = await api(`${endpoint}?id=${editing.id}`, { method: "PATCH", body: editing.draft });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setEditing(null);
    setMsg(`${singular} updated.`);
    void load();
  }

  async function remove(ids: string[]) {
    setBusy(true);
    const errors: string[] = [];
    for (const id of ids) {
      const r = await api(`${endpoint}?id=${id}`, { method: "DELETE" });
      if (!r.ok) errors.push(r.message);
    }
    setBusy(false);
    setConfirmDelete(null);
    setSelected([]);
    setMsg(errors.length ? errorText(errors.join(" ")) : `${ids.length} ${ids.length === 1 ? singular.toLowerCase() : plural.toLowerCase()} deleted.`);
    void load();
  }

  const header = (key: SortKey, label: string, style?: React.CSSProperties) => (
    <th scope="col" className="sortable" style={style}>
      <a
        href="#"
        onClick={(e) => {
          e.preventDefault();
          setSort((s) => ({ key, asc: s.key === key ? !s.asc : true }));
        }}
      >
        {label}
        <span className="sa-sort" aria-hidden="true">
          <span className={sort.key === key && sort.asc ? "on" : ""}>▲</span>
          <span className={sort.key === key && !sort.asc ? "on" : ""}>▼</span>
        </span>
      </a>
    </th>
  );
  const archive = (slug: string) => `${siteUrl}/${isCat ? "category" : "tag"}/${slug}/`;
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  const head = (
    <tr>
      <td className="check-column">
        <input type="checkbox" aria-label="Select all" checked={allChecked} onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])} />
      </td>
      {header("name", "Name")}
      {header("description", "Description")}
      {header("slug", "Slug")}
      {header("count", "Count", { width: "5em", textAlign: "right" })}
    </tr>
  );

  return (
    <>
      <PageHeader title={plural} />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      <div className="sa-toprow" style={{ justifyContent: "flex-end" }}>
        <div className="search-box">
          <label className="sa-sr" htmlFor="tag-search">
            Search {plural}
          </label>
          <input id="tag-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="button">
            Search {plural}
          </button>
        </div>
      </div>
      <div className="sa-cols">
        <div>
          {canManage ? (
            <form onSubmit={add}>
              <h2>Add {singular}</h2>
              <div className="form-field">
                <label className="sa-label" htmlFor="tag-name">
                  Name
                </label>
                <input id="tag-name" type="text" className="large-text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <p className="description">The name is how it appears on your site.</p>
              </div>
              <div className="form-field">
                <label className="sa-label" htmlFor="tag-slug">
                  Slug
                </label>
                <input id="tag-slug" type="text" className="large-text" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
                <p className="description">The &quot;slug&quot; is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens.</p>
              </div>
              {isCat && (
                <div className="form-field">
                  <label className="sa-label" htmlFor="parent">
                    Parent Category
                  </label>
                  <select id="parent" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
                    <option value="">None</option>
                    {(items ?? []).map((t) => (
                      <option key={t.id} value={t.id}>
                        {"— ".repeat(depth(t))}
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <p className="description">Assign a parent term to create a hierarchy. The term Jazz, for example, would be the parent of Bebop and Big Band.</p>
                </div>
              )}
              <div className="form-field">
                <label className="sa-label" htmlFor="tag-description">
                  Description
                </label>
                <textarea id="tag-description" className="large-text" rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                <p className="description">The description is not prominent by default; however, some themes may show it.</p>
              </div>
              <button type="submit" className="button button-primary" disabled={busy}>
                Add {singular}
              </button>
            </form>
          ) : (
            <p className="description">You can view {plural.toLowerCase()} but not change them. That needs the &quot;taxonomy.manage&quot; permission.</p>
          )}
        </div>
        <div>
          <div className="tablenav">
            {canManage && (
              <>
                <select aria-label="Bulk actions" value={bulk} onChange={(e) => setBulk(e.target.value)}>
                  <option value="">Bulk actions</option>
                  <option value="delete">Delete</option>
                </select>
                <button type="button" className="button" onClick={() => (bulk === "delete" && selected.length ? setConfirmDelete(selected) : setMsg(selected.length ? "Error: Choose a bulk action." : "Error: Select at least one item first."))}>
                  Apply
                </button>
              </>
            )}
            <div className="tablenav-pages">
              {rows.length} item{rows.length === 1 ? "" : "s"}
            </div>
          </div>
          {!items ? (
            <Loading />
          ) : (
            <div className="sa-table-scroll">
              <table className="widefat sa-fixed striped">
                <thead>{head}</thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={5}>No {plural.toLowerCase()} found.</td>
                    </tr>
                  )}
                  {rows.map((t) =>
                    editing?.id === t.id ? (
                      <tr key={t.id} style={{ background: "#f0f6fc" }}>
                        <td colSpan={5}>
                          <fieldset style={{ border: 0, padding: 0 }}>
                            <legend>
                              <strong>{editing.quick ? "Quick Edit" : `Edit ${singular}`}</strong>
                            </legend>
                            <div className="sa-grid2" style={{ gap: 10 }}>
                              <label>
                                Name
                                <input type="text" className="large-text" value={editing.draft.name ?? ""} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, name: e.target.value } })} />
                              </label>
                              <label>
                                Slug
                                <input type="text" className="large-text" value={editing.draft.slug ?? ""} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, slug: e.target.value } })} />
                              </label>
                              {!editing.quick && isCat && (
                                <label>
                                  Parent
                                  <select value={editing.draft.parent_id ?? ""} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, parent_id: e.target.value || null } })}>
                                    <option value="">None</option>
                                    {(items ?? [])
                                      .filter((x) => x.id !== t.id)
                                      .map((x) => (
                                        <option key={x.id} value={x.id}>
                                          {x.name}
                                        </option>
                                      ))}
                                  </select>
                                </label>
                              )}
                              {!editing.quick && (
                                <label>
                                  Description
                                  <textarea className="large-text" rows={2} value={editing.draft.description ?? ""} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, description: e.target.value } })} />
                                </label>
                              )}
                              {!editing.quick && isCat && (
                                <>
                                  <label>
                                    SEO Title
                                    <input type="text" className="large-text" value={editing.draft.seo_title ?? ""} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, seo_title: e.target.value } })} />
                                  </label>
                                  <label>
                                    Meta Description
                                    <textarea className="large-text" rows={2} value={editing.draft.meta_description ?? ""} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, meta_description: e.target.value } })} />
                                  </label>
                                  <label>
                                    <input type="checkbox" checked={editing.draft.robots_index !== false} onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, robots_index: e.target.checked } })} /> Allow search engines to index this archive
                                  </label>
                                </>
                              )}
                            </div>
                            {editing.draft.slug !== t.slug && <p className="description">Changing the slug adds a 301 redirect from the old archive address.</p>}
                            <div className="sa-row" style={{ marginTop: 8 }}>
                              <button type="button" className="button button-primary" disabled={busy} onClick={saveEdit}>
                                Update
                              </button>
                              <button type="button" className="button" onClick={() => setEditing(null)}>
                                Cancel
                              </button>
                            </div>
                          </fieldset>
                        </td>
                      </tr>
                    ) : (
                      <tr key={t.id}>
                        <th scope="row" className="check-column">
                          <input
                            type="checkbox"
                            aria-label={`Select ${t.name}`}
                            checked={selected.includes(t.id)}
                            onChange={(e) => setSelected((s) => (e.target.checked ? [...s, t.id] : s.filter((x) => x !== t.id)))}
                          />
                        </th>
                        <td className="column-title">
                          <strong>
                            {"— ".repeat(isCat ? depth(t) : 0)}
                            {t.name}
                          </strong>
                          <div className="row-actions">
                            {canManage && (
                              <>
                                <span>
                                  <button type="button" className="button-link" onClick={() => setEditing({ id: t.id, quick: false, draft: { name: t.name, slug: t.slug, description: t.description, parent_id: t.parent_id ?? null, seo_title: t.seo_title, meta_description: t.meta_description, robots_index: t.robots_index } })}>
                                    Edit
                                  </button>
                                </span>
                                <span>
                                  <button type="button" className="button-link" onClick={() => setEditing({ id: t.id, quick: true, draft: { name: t.name, slug: t.slug } })}>
                                    Quick Edit
                                  </button>
                                </span>
                                <span className="delete">
                                  <button type="button" className="button-link" onClick={() => setConfirmDelete([t.id])}>
                                    Delete
                                  </button>
                                </span>
                              </>
                            )}
                            <span>
                              <a href={archive(t.slug)} target="_blank" rel="noopener">
                                View
                              </a>
                            </span>
                          </div>
                        </td>
                        <td>{t.description || <span className="sa-muted">—</span>}</td>
                        <td>{t.slug}</td>
                        <td style={{ textAlign: "right" }}>
                          <a href={`/seo-admin/blog?${isCat ? "category_id" : "tag_id"}=${t.id}`}>{t.count}</a>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
                <tfoot>{head}</tfoot>
              </table>
            </div>
          )}
          <p className="description">
            {isCat
              ? "Deleting a category does not delete the posts in that category. Instead, posts that were only assigned to the deleted category are set to the default category Uncategorized."
              : "Tag archives default to noindex until they have at least 3 published posts."}
          </p>
        </div>
      </div>
      {confirmDelete && (
        <ConfirmModal title={`Delete ${confirmDelete.length === 1 ? singular : plural}`} danger confirmLabel="Delete" busy={busy} onCancel={() => setConfirmDelete(null)} onConfirm={() => remove(confirmDelete)}>
          <p>{isCat ? "Posts only in a deleted category move to the default category, and its archive URL redirects to /blog/. Continue?" : "Continue?"}</p>
        </ConfirmModal>
      )}
    </>
  );
}
