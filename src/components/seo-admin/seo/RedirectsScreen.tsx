"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "../api-client";
import { ConfirmModal, Loading, PageHeader, StatusNotice } from "../ui";

/** URL redirects, single hop (spec §7.9). */

interface Rule {
  id: string;
  source_path: string;
  target_url: string | null;
  http_code: number;
  hits: number;
  notes: string | null;
  auto_created: boolean;
}

const CODES: [number, string][] = [
  [301, "301 Permanent (Default)"],
  [302, "302 Temporary"],
  [307, "307 Temporary (Strict)"],
  [308, "308 Permanent (Strict)"],
  [410, "410 Content Gone"],
];

export function RedirectsScreen({ initialSource }: { initialSource: string }) {
  const [items, setItems] = useState<Rule[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ source_path: initialSource, target_url: "", http_code: 301, notes: "" });
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Rule | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ items: Rule[] }>("redirects");
    if (!r.ok) return setMsg(errorText(r.message));
    setItems(r.data.items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api("redirects", { body: { ...form, target_url: form.http_code === 410 ? null : form.target_url } });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg("Redirect rule saved.");
    setForm({ source_path: "", target_url: "", http_code: 301, notes: "" });
    void load();
  }

  async function remove(rule: Rule) {
    setBusy(true);
    const r = await api(`redirects?id=${rule.id}`, { method: "DELETE" });
    setBusy(false);
    setDel(null);
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg("Redirect rule deleted.");
    void load();
  }

  return (
    <>
      <PageHeader title="URL Redirects (301 Single Hop)" subtitle="Every rule points straight at the final URL: chains and loops are refused when you save." />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      <div className="sa-cols">
        <form onSubmit={save}>
          <h2>Add Redirect</h2>
          <label className="sa-label" htmlFor="rd-source">
            Source Path (Relative) *
          </label>
          <input id="rd-source" type="text" className="large-text" required placeholder="/blog/old-slug/" value={form.source_path} onChange={(e) => setForm({ ...form, source_path: e.target.value })} />
          <label className="sa-label" htmlFor="rd-target">
            Target URL (Relative or Absolute) *
          </label>
          <input
            id="rd-target"
            type="text"
            className="large-text"
            required={form.http_code !== 410}
            disabled={form.http_code === 410}
            placeholder="/new-page/ or https://…"
            value={form.http_code === 410 ? "" : form.target_url}
            onChange={(e) => setForm({ ...form, target_url: e.target.value })}
          />
          <label className="sa-label" htmlFor="rd-code">
            HTTP Status Code
          </label>
          <select id="rd-code" value={form.http_code} onChange={(e) => setForm({ ...form, http_code: Number(e.target.value) })}>
            {CODES.map(([c, l]) => (
              <option key={c} value={c}>
                {l}
              </option>
            ))}
          </select>
          <label className="sa-label" htmlFor="rd-notes">
            Note / Reason
          </label>
          <input id="rd-notes" type="text" className="large-text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <p style={{ marginTop: 12 }}>
            <button type="submit" className="button button-primary" disabled={busy}>
              Save Redirect Rule
            </button>
          </p>
        </form>
        <div>
          {!items ? (
            <Loading />
          ) : (
            <div className="sa-table-scroll">
              <table className="widefat sa-fixed striped">
                <thead>
                  <tr>
                    <th>Source Path</th>
                    <th>Target URL</th>
                    <th style={{ width: "5em" }}>Type</th>
                    <th style={{ width: "5em" }}>Hits</th>
                    <th style={{ width: "6em" }}></th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={5}>No redirects yet.</td>
                    </tr>
                  )}
                  {items.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <code className="sa-red-text">{r.source_path}</code>
                        {(r.notes || r.auto_created) && (
                          <div className="sa-muted" style={{ fontSize: 12 }}>
                            {r.notes}
                            {r.auto_created ? " (automatic)" : ""}
                          </div>
                        )}
                      </td>
                      <td>{r.target_url ? <code style={{ color: "var(--sa-accent)" }}>{r.target_url}</code> : <span className="sa-muted">—</span>}</td>
                      <td>{r.http_code}</td>
                      <td>{r.hits}</td>
                      <td>
                        <button type="button" className="button-link sa-danger" onClick={() => setDel(r)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {del && (
        <ConfirmModal title="Delete redirect" danger confirmLabel="Delete" busy={busy} onCancel={() => setDel(null)} onConfirm={() => remove(del)}>
          <p>
            Delete the redirect from <code>{del.source_path}</code>? Visitors to that address will get whatever the site serves there (often a 404).
          </p>
        </ConfirmModal>
      )}
    </>
  );
}
