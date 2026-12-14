"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "../api-client";
import { fmtDate, Loading, PageHeader, StatusNotice } from "../ui";

/** Audit log, last 100 entries (spec §7.15). */

interface Entry {
  id: number;
  created_at: string;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
}

const short = (v: unknown) => {
  if (v === null || v === undefined) return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 79)}…` : s;
};

export function AuditLogScreen() {
  const [filter, setFilter] = useState("");
  const [items, setItems] = useState<Entry[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async (action: string) => {
    setItems(null);
    const r = await api<{ items: Entry[] }>(`audit-logs?limit=100${action ? `&action=${encodeURIComponent(action)}` : ""}`);
    if (!r.ok) return setMsg(errorText(r.message));
    setItems(r.data.items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load("");
  }, [load]);

  return (
    <>
      <PageHeader title="Audit Log" subtitle="Append-only record of content, SEO, redirect, robots and login changes." />
      <StatusNotice message={msg} />
      <form
        className="search-box"
        style={{ margin: "8px 0" }}
        onSubmit={(e) => {
          e.preventDefault();
          void load(filter.trim());
        }}
      >
        <label className="sa-sr" htmlFor="audit-filter">
          Filter by action
        </label>
        <input id="audit-filter" type="search" className="regular-text" placeholder="Filter by action, e.g. post.publish" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button type="submit" className="button">
          Filter
        </button>
      </form>
      {!items ? (
        <Loading />
      ) : (
        <div className="sa-table-scroll">
          <table className="widefat sa-fixed striped">
            <thead>
              <tr>
                <th style={{ width: "14em" }}>When</th>
                <th style={{ width: "13em" }}>Action</th>
                <th style={{ width: "12em" }}>Entity</th>
                <th style={{ width: "8em" }}>Role</th>
                <th>Before → After</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr>
                  <td colSpan={5}>No entries found.</td>
                </tr>
              )}
              {items.map((e) => (
                <tr key={e.id}>
                  <td>
                    {fmtDate(e.created_at)}
                    <div className="sa-muted" style={{ fontSize: 12 }}>
                      {e.actor_email ?? "System"}
                    </div>
                  </td>
                  <td>
                    <code>{e.action}</code>
                  </td>
                  <td>
                    {e.entity_type}
                    {e.entity_id ? <span className="sa-muted"> {e.entity_id.slice(0, 8)}</span> : null}
                  </td>
                  <td>{e.actor_role ?? "—"}</td>
                  <td className="sa-mono" style={{ fontSize: 12 }}>
                    {short(e.before)} → {short(e.after)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
