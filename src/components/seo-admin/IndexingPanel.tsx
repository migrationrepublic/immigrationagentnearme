"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "./api-client";
import { fmtDate } from "./ui";

/** Per-post indexing status, requests and live page check (spec §7.11). */

const STATUS_TEXT: Record<string, string> = {
  not_submitted: "Not submitted",
  submitted: "Submitted",
  accepted: "Accepted by a channel",
  crawled: "Crawled by Google",
  indexed: "Indexed (confirmed by Google)",
  not_indexed: "Not indexed (per Google)",
  failed: "Failed",
  not_published: "Not published",
};

interface Inspection {
  verdict: string | null;
  coverage_state?: string | null;
  last_crawl_time: string | null;
  google_canonical: string | null;
  user_canonical: string | null;
}
interface Submission {
  id: number;
  channel: string;
  action: string;
  status: string;
  response_code: number | null;
  requested_at: string;
}
interface Step {
  name: string;
  status: "done" | "failed" | "skipped";
  message: string;
}

export function IndexingPanel({ postId, permissions }: { postId: string; permissions: string[] }) {
  const canSubmit = permissions.includes("indexing.submit");
  const [data, setData] = useState<{ status: string; inspection: Inspection | null; canonicalMismatch: boolean; submissions: Submission[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [links, setLinks] = useState<{ url: string; inspectLink: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [verify, setVerify] = useState<{ ok: boolean; problems: string[]; checked_at: string } | null>(null);

  const load = useCallback(async () => {
    const [r, v] = await Promise.all([api<NonNullable<typeof data>>(`posts/${postId}/indexing`), api<{ verification: typeof verify }>(`posts/${postId}/verify`)]);
    if (r.ok) setData(r.data);
    else setMsg(errorText(r.message));
    if (v.ok && v.data.verification?.checked_at) setVerify(v.data.verification);
  }, [postId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function request(manual = false) {
    setBusy(manual ? "manual" : "request");
    setMsg(null);
    const r = await api<{ steps?: Step[]; url: string; inspectLink: string; reasons?: string[]; message?: string }>(`posts/${postId}/indexing/request`, { body: { manualRequested: manual } });
    setBusy(null);
    if (!r.ok) {
      const reasons = r.data.reasons?.length ? ` ${r.data.reasons.join(" ")}` : "";
      return setMsg(errorText(r.message + reasons));
    }
    if (manual) setMsg(r.message);
    else {
      setSteps(r.data.steps ?? []);
      setLinks({ url: r.data.url, inspectLink: r.data.inspectLink });
    }
    void load();
  }

  async function inspect() {
    setBusy("inspect");
    setMsg(null);
    const r = await api(`posts/${postId}/indexing/inspect`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg("Google status updated.");
    void load();
  }

  async function verifyNow() {
    setBusy("verify");
    const r = await api<{ ok: boolean; problems: string[]; checked_at: string }>(`posts/${postId}/verify`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return setMsg(errorText(r.message));
    setVerify(r.data);
  }

  const ins = data?.inspection;
  return (
    <div>
      <p>
        <strong>Google index status:</strong> {data ? STATUS_TEXT[data.status] ?? data.status : "Loading…"}
      </p>
      {ins && (
        <p className="sa-muted">
          Last inspection: {ins.coverage_state || ins.verdict || "—"} · last crawl {fmtDate(ins.last_crawl_time)}
        </p>
      )}
      {data?.canonicalMismatch && (
        <p className="sa-warnlist">
          ⚠ Google chose a different canonical: <code>{ins?.google_canonical}</code>
        </p>
      )}
      <p className="description">A submission is a hint only: it never guarantees crawling, indexing, rich results or rankings.</p>
      <div className="sa-row">
        <button type="button" className="button button-primary" disabled={!canSubmit || !!busy} onClick={() => request(false)}>
          {busy === "request" ? "Requesting…" : "Request indexing"}
        </button>
        <button type="button" className="button" disabled={!canSubmit || !!busy} onClick={inspect}>
          {busy === "inspect" ? "Checking…" : "Check Google status now"}
        </button>
      </div>
      {msg && <p className={msg.startsWith("Error") ? "sa-red-text" : ""}>{msg}</p>}
      {steps && (
        <ul style={{ margin: "8px 0" }}>
          {steps.map((s) => (
            <li key={s.name}>
              {s.status === "done" ? "✔" : s.status === "failed" ? "✖" : "•"} <strong>{s.name}:</strong> {s.message}
            </li>
          ))}
        </ul>
      )}
      {links && (
        <div className="sa-row">
          <a
            className="button"
            href={links.inspectLink}
            target="_blank"
            rel="noopener"
            onClick={() => {
              void navigator.clipboard?.writeText(links.url);
            }}
          >
            Open Search Console (URL copied)
          </a>
          <button type="button" className="button" disabled={!!busy} onClick={() => request(true)}>
            I requested indexing in Search Console
          </button>
        </div>
      )}
      <p>
        <button type="button" className="button-link" aria-expanded={historyOpen} onClick={() => setHistoryOpen((o) => !o)}>
          {historyOpen ? "▾" : "▸"} Channel history ({data?.submissions.length ?? 0})
        </button>
      </p>
      {historyOpen && data && (
        <table className="widefat striped">
          <thead>
            <tr>
              <th>When</th>
              <th>Channel</th>
              <th>Status</th>
              <th>HTTP</th>
            </tr>
          </thead>
          <tbody>
            {data.submissions.length === 0 ? (
              <tr>
                <td colSpan={4}>No submissions yet.</td>
              </tr>
            ) : (
              data.submissions.map((s) => (
                <tr key={s.id}>
                  <td>{fmtDate(s.requested_at)}</td>
                  <td>{s.channel}</td>
                  <td>{s.status}</td>
                  <td>{s.response_code ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      )}
      <h3 style={{ marginTop: 12 }}>Live page check</h3>
      <button type="button" className="button" disabled={!!busy} onClick={verifyNow}>
        {busy === "verify" ? "Checking…" : "Verify live page"}
      </button>
      {verify &&
        (verify.ok ? (
          <p style={{ color: "#00a32a" }}>✓ The live page matches the saved SEO settings ({fmtDate(verify.checked_at)})</p>
        ) : (
          <ul>
            {verify.problems.map((p, i) => (
              <li key={i} className="sa-red-text">
                ✕ {p}
              </li>
            ))}
          </ul>
        ))}
      <p>
        <Link href="/seo-admin/seo/integrations">Manage integrations</Link>
      </p>
    </div>
  );
}
