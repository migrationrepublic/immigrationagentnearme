"use client";

import { useEffect, useState } from "react";
import { api, errorText } from "../api-client";
import { Loading, PageHeader, StatusNotice } from "../ui";

/** SEO Reports (spec §7.8). */

interface Report {
  orphans: { id: string; title: string; url: string }[];
  broken: { id: number; source: { id: string; title: string }; target: string; anchor: string; status: string }[];
  redirected: { id: number; source: { id: string; title: string }; current: string; updateTo: string }[];
}
interface NotFound {
  path: string;
  hits: number;
  first: string;
  last: string;
}
type Tab = "orphans" | "broken" | "redirected" | "404";

export function ReportsScreen() {
  const [tab, setTab] = useState<Tab>("orphans");
  const [report, setReport] = useState<Report | null>(null);
  const [nf, setNf] = useState<NotFound[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([api<Report>("links/report"), api<{ items: NotFound[] }>("404s?days=90")]).then(([r, n]) => {
      if (r.ok) setReport(r.data);
      else setMsg(errorText(r.message));
      if (n.ok) setNf(n.data.items);
      else setMsg(errorText(n.message));
    });
  }, []);

  const tabs: [Tab, string, number | undefined][] = [
    ["orphans", "Orphan posts", report?.orphans.length],
    ["broken", "Broken internal links", report?.broken.length],
    ["redirected", "Links to redirects", report?.redirected.length],
    ["404", "404 monitor", nf?.length],
  ];
  const edit = (id: string) => `/seo-admin/blog/${id}`;

  return (
    <>
      <PageHeader
        title="SEO Reports"
        subtitle="Orphan posts, broken or redirected internal links and 404 hits (last 90 days). These checks guide editors; they do not guarantee rankings."
      />
      <StatusNotice message={msg} />
      <div className="sa-tabs" role="tablist">
        {tabs.map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "sa-active" : undefined} onClick={() => setTab(id)}>
            {label} <span className="sa-pill">{n ?? "…"}</span>
          </button>
        ))}
      </div>
      {!report || !nf ? (
        <Loading />
      ) : (
        <div className="sa-table-scroll">
          {tab === "orphans" && (
            <table className="widefat sa-fixed striped">
              <thead>
                <tr>
                  <th>Post</th>
                  <th>URL</th>
                </tr>
              </thead>
              <tbody>
                {report.orphans.length === 0 ? (
                  <tr>
                    <td colSpan={2}>No orphan posts. Every published post has an incoming internal link.</td>
                  </tr>
                ) : (
                  report.orphans.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <a href={edit(o.id)}>{o.title}</a>
                      </td>
                      <td>
                        <a href={o.url} target="_blank" rel="noopener">
                          {o.url}
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
          {tab === "broken" && (
            <table className="widefat sa-fixed striped">
              <thead>
                <tr>
                  <th>Source post</th>
                  <th>Links to</th>
                  <th>Anchor</th>
                  <th style={{ width: "10em" }}>Target status</th>
                </tr>
              </thead>
              <tbody>
                {report.broken.length === 0 ? (
                  <tr>
                    <td colSpan={4}>No broken internal links.</td>
                  </tr>
                ) : (
                  report.broken.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <a href={edit(b.source.id)}>{b.source.title}</a>
                      </td>
                      <td>
                        <code>{b.target}</code>
                      </td>
                      <td>{b.anchor || "—"}</td>
                      <td className="sa-red-text">{b.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
          {tab === "redirected" && (
            <table className="widefat sa-fixed striped">
              <thead>
                <tr>
                  <th>Source post</th>
                  <th>Current link</th>
                  <th>Update to</th>
                </tr>
              </thead>
              <tbody>
                {report.redirected.length === 0 ? (
                  <tr>
                    <td colSpan={3}>No internal links point to redirected URLs.</td>
                  </tr>
                ) : (
                  report.redirected.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <a href={edit(r.source.id)}>{r.source.title}</a>
                      </td>
                      <td>
                        <code>{r.current}</code>
                      </td>
                      <td>
                        <code>{r.updateTo}</code>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
          {tab === "404" && (
            <table className="widefat sa-fixed striped">
              <thead>
                <tr>
                  <th>Path</th>
                  <th style={{ width: "6em" }}>Hits</th>
                  <th style={{ width: "9em" }}>First seen</th>
                  <th style={{ width: "9em" }}>Last seen</th>
                  <th style={{ width: "9em" }}></th>
                </tr>
              </thead>
              <tbody>
                {nf.length === 0 ? (
                  <tr>
                    <td colSpan={5}>No 404 hits recorded.</td>
                  </tr>
                ) : (
                  nf.map((n) => (
                    <tr key={n.path}>
                      <td>
                        <code>{n.path}</code>
                      </td>
                      <td>{n.hits}</td>
                      <td>{n.first}</td>
                      <td>{n.last}</td>
                      <td>
                        <a href={`/seo-admin/seo/redirects?source=${encodeURIComponent(n.path)}`}>Create redirect</a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );
}
