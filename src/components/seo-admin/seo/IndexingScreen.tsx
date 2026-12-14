"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "../api-client";
import { fmtDate, Loading, PageHeader, Postbox, StatusNotice } from "../ui";

/** Sitemaps & Indexing (spec §7.11). */

interface Sitemaps {
  index: string;
  files: { name: string; urls: number }[];
  excludedPublishedPosts: number;
  note: string;
}
interface Submission {
  id: number;
  requested_at: string;
  channel: string;
  action: string;
  url: string;
  status: string;
  response_code: number | null;
}

export function IndexingScreen({ canSubmit }: { canSubmit: boolean }) {
  const [maps, setMaps] = useState<Sitemaps | null>(null);
  const [items, setItems] = useState<Submission[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, h] = await Promise.all([api<Sitemaps>("sitemaps"), api<{ items: Submission[] }>("indexing/history")]);
    if (s.ok) setMaps(s.data);
    else setMsg(errorText(s.message));
    if (h.ok) setItems(h.data.items);
    else setMsg(errorText(h.message));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function retry() {
    setBusy(true);
    const r = await api("indexing/retry", { method: "POST" });
    setBusy(false);
    setMsg(r.ok ? r.message : errorText(r.message));
    void load();
  }

  const listed = maps?.files.reduce((n, f) => n + f.urls, 0) ?? 0;
  return (
    <>
      <PageHeader title="Sitemaps & Indexing" subtitle="Submission history per channel. A submission is a hint only: it never guarantees crawling, indexing, rich results or rankings." />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      <Postbox title="XML sitemaps">
        {!maps ? (
          <Loading />
        ) : (
          <>
            <p>
              Sitemap index:{" "}
              <a href={maps.index} target="_blank" rel="noopener">
                {maps.index}
              </a>
            </p>
            <p>
              {listed} indexable posts listed · {maps.excludedPublishedPosts} published posts excluded (noindex or manually excluded)
            </p>
            <ul className="sa-stack">
              {maps.files.map((f) => (
                <li key={f.name}>
                  <code>{f.name}</code> — {f.urls} URL{f.urls === 1 ? "" : "s"}
                </li>
              ))}
            </ul>
            <p className="description">{maps.note}</p>
          </>
        )}
      </Postbox>
      {canSubmit && (
        <p>
          <button type="button" className="button" disabled={busy} onClick={retry}>
            Retry failed IndexNow submissions
          </button>
        </p>
      )}
      {!items ? (
        <Loading />
      ) : (
        <div className="sa-table-scroll">
          <table className="widefat sa-fixed striped">
            <thead>
              <tr>
                <th style={{ width: "12em" }}>When</th>
                <th style={{ width: "9em" }}>Channel</th>
                <th style={{ width: "7em" }}>Action</th>
                <th>URL</th>
                <th style={{ width: "7em" }}>Status</th>
                <th style={{ width: "5em" }}>HTTP</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6}>No submissions yet. IndexNow notifications appear here after you request indexing on a published post.</td>
                </tr>
              ) : (
                items.map((s) => (
                  <tr key={s.id}>
                    <td>{fmtDate(s.requested_at)}</td>
                    <td>{s.channel}</td>
                    <td>{s.action}</td>
                    <td style={{ overflowWrap: "anywhere" }}>{s.url}</td>
                    <td className={s.status === "failed" ? "sa-red-text" : undefined}>{s.status}</td>
                    <td>{s.response_code ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
