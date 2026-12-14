"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "./api-client";
import { Loading, PageHeader, StatusNotice } from "./ui";

/** Author profiles for E-E-A-T and Person schema (spec §7.6). */

interface Author {
  id: string;
  display_name: string;
  slug: string;
  job_title: string | null;
  bio_short: string | null;
  credentials: { name?: string; issuedBy?: string }[];
  same_as: string[];
  active: boolean;
  published_count?: number;
}

const EMPTY = { display_name: "", slug: "", job_title: "", bio_short: "", credential: "", credential_issuer: "", same_as: "" };

export function AuthorsScreen({ siteUrl, canManage }: { siteUrl: string; canManage: boolean }) {
  const [items, setItems] = useState<Author[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ items: Author[] }>("authors");
    if (!r.ok) return setMsg(errorText(r.message));
    setItems(r.data.items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = { ...form, slug: editId ? undefined : form.slug || undefined };
    const r = editId ? await api(`authors?id=${editId}`, { method: "PATCH", body }) : await api("authors", { body });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg(editId ? "Author profile updated." : "Author profile added.");
    setForm(EMPTY);
    setEditId(null);
    void load();
  }

  async function toggle(a: Author) {
    const r = await api(`authors?id=${a.id}`, { method: "PATCH", body: { active: !a.active } });
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg(a.active ? "Author deactivated." : "Author activated.");
    void load();
  }

  const bio = form.bio_short.trim().length;
  return (
    <>
      <PageHeader title="Author Profiles (E-E-A-T & Person Schema)" />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      <div className="sa-cols">
        <div>
          {canManage ? (
            <form onSubmit={submit}>
              <h2>{editId ? "Update Author Profile" : "Add Author Profile"}</h2>
              <label className="sa-label" htmlFor="au-name">
                Display Name *
              </label>
              <input id="au-name" type="text" className="large-text" required value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
              {!editId && (
                <>
                  <label className="sa-label" htmlFor="au-slug">
                    Slug (optional)
                  </label>
                  <input id="au-slug" type="text" className="large-text" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
                </>
              )}
              <label className="sa-label" htmlFor="au-job">
                Professional Job Title *
              </label>
              <input id="au-job" type="text" className="large-text" required placeholder="Registered Migration Agent (MARN 1234567)" value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
              <label className="sa-label" htmlFor="au-bio">
                Short Bio <span className={bio && (bio < 50 || bio > 600) ? "sa-red-text" : "sa-muted"}>({bio} / 50–600 characters)</span>
              </label>
              <textarea id="au-bio" className="large-text" rows={4} value={form.bio_short} onChange={(e) => setForm({ ...form, bio_short: e.target.value })} />
              <label className="sa-label" htmlFor="au-cred">
                Primary Qualification / Credential
              </label>
              <input id="au-cred" type="text" className="large-text" value={form.credential} onChange={(e) => setForm({ ...form, credential: e.target.value })} />
              <label className="sa-label" htmlFor="au-issuer">
                Issued by
              </label>
              <input id="au-issuer" type="text" className="large-text" placeholder="Office of the Migration Agents Registration Authority" value={form.credential_issuer} onChange={(e) => setForm({ ...form, credential_issuer: e.target.value })} />
              <label className="sa-label" htmlFor="au-sameas">
                LinkedIn or Official Profile URL
              </label>
              <input id="au-sameas" type="url" className="large-text" value={form.same_as} onChange={(e) => setForm({ ...form, same_as: e.target.value })} />
              <div className="sa-row" style={{ marginTop: 12 }}>
                <button type="submit" className="button button-primary" disabled={busy}>
                  {editId ? "Update Author Profile" : "Add Author Profile"}
                </button>
                {editId && (
                  <button
                    type="button"
                    className="button"
                    onClick={() => {
                      setEditId(null);
                      setForm(EMPTY);
                    }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          ) : (
            <p className="description">Managing author profiles needs the &quot;authors.manage&quot; permission.</p>
          )}
        </div>
        <div>
          {!items ? (
            <Loading />
          ) : (
            <div className="sa-table-scroll">
              <table className="widefat sa-fixed striped">
                <thead>
                  <tr>
                    <th>Author Name</th>
                    <th>Job Title</th>
                    <th style={{ width: "9em" }}>Published Articles</th>
                    <th style={{ width: "8em" }}>Profile</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={4}>No author profiles yet.</td>
                    </tr>
                  )}
                  {items.map((a) => (
                    <tr key={a.id}>
                      <td className="column-title">
                        <strong>
                          {a.display_name}
                          {!a.active && <span className="post-state"> — Inactive</span>}
                        </strong>
                        <div>
                          <code>/author/{a.slug}/</code>
                        </div>
                        {canManage && (
                          <div className="row-actions">
                            <span>
                              <button
                                type="button"
                                className="button-link"
                                onClick={() => {
                                  setEditId(a.id);
                                  setForm({
                                    display_name: a.display_name,
                                    slug: a.slug,
                                    job_title: a.job_title ?? "",
                                    bio_short: a.bio_short ?? "",
                                    credential: a.credentials?.[0]?.name ?? "",
                                    credential_issuer: a.credentials?.[0]?.issuedBy ?? "",
                                    same_as: a.same_as?.[0] ?? "",
                                  });
                                }}
                              >
                                Edit
                              </button>
                            </span>
                            <span className={a.active ? "delete" : undefined}>
                              <button type="button" className="button-link" onClick={() => toggle(a)}>
                                {a.active ? "Deactivate" : "Activate"}
                              </button>
                            </span>
                          </div>
                        )}
                      </td>
                      <td>{a.job_title || "—"}</td>
                      <td>{a.published_count ?? 0}</td>
                      <td>
                        <a href={`${siteUrl}/author/${a.slug}/`} target="_blank" rel="noopener">
                          View Profile ↗
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
