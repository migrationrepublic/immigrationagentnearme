"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AI_CRAWLERS, isAiCrawlerBlocked, setAiCrawlerBlocked, TESTER_AGENTS, type DiffLine, type RobotsValidation } from "@/modules/cms/core/robots-rules";
import { api, errorText } from "../api-client";
import { ConfirmModal, fmtDate, Loading, PageHeader, Postbox, StatusNotice } from "../ui";

/** robots.txt editor, tester, AI crawlers, llms.txt and version history (spec §7.10). */

interface Version {
  id: string;
  content: string;
  created_at: string;
  active: boolean;
  note: string | null;
  user: string;
}
interface Review {
  validation: RobotsValidation;
  diff: DiffLine[];
  final: string;
}
interface Llms {
  enabled: boolean;
  content: string;
  gscGenerativeSetting: "not_recorded" | "include" | "exclude";
  recordedAt: string | null;
}

export function RobotsScreen({ siteUrl, canEdit }: { siteUrl: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [note, setNote] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState({ path: "/", agent: "Googlebot" });
  const [testResult, setTestResult] = useState<string | null>(null);
  const [llms, setLlms] = useState<Llms | null>(null);
  const [restore, setRestore] = useState<Version | null>(null);
  const gutter = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const [r, l] = await Promise.all([api<{ content: string; versions: Version[] }>("robots-txt"), api<{ settings: Llms }>("settings/llms")]);
    if (!r.ok) return setMsg(errorText(r.message));
    setSaved(r.data.content);
    setContent(r.data.content);
    setVersions(r.data.versions);
    if (l.ok) setLlms(l.data.settings);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  const changed = saved !== null && content !== saved;
  const lines = Math.max(12, content.split("\n").length);

  async function doReview() {
    setBusy(true);
    const r = await api<Review>("robots-txt", { body: { content } });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setReview(r.data);
    setConfirm("");
  }

  async function publish() {
    setBusy(true);
    const r = await api("robots-txt", { method: "PUT", body: { content, note, confirm } });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg(r.message);
    setReview(null);
    setNote("");
    void load();
  }

  async function runTest() {
    const r = await api<{ allowed: boolean; rule: string | null; agent: string | null }>("robots-txt/test", { body: { content, path: test.path, userAgent: test.agent } });
    if (!r.ok) return setTestResult(errorText(r.message));
    setTestResult(r.data.allowed ? (r.data.rule ? `Allowed — matching rule: ${r.data.rule}` : "Allowed — no rule matches") : `Blocked — matching rule: ${r.data.rule}`);
  }

  async function saveLlms() {
    if (!llms) return;
    setBusy(true);
    const r = await api<{ settings: Llms }>("settings/llms", { method: "PUT", body: llms });
    setBusy(false);
    if (!r.ok) return setMsg(errorText(r.message));
    setLlms(r.data.settings);
    setMsg(r.message);
  }

  async function doRestore(v: Version) {
    setBusy(true);
    const r = await api("robots-txt", { method: "PATCH", body: { versionId: v.id, confirm: "CONFIRM" } });
    setBusy(false);
    setRestore(null);
    if (!r.ok) return setMsg(errorText(r.message));
    setMsg(r.message);
    void load();
  }

  const hasDanger = !!review?.validation.dangers.length;
  return (
    <>
      <PageHeader
        title="Robots.txt, AI crawlers & llms.txt"
        subtitle="Controls what crawlers may fetch. Wrong rules can remove your site from Google, so every change is validated, reviewed and versioned. robots.txt is not an indexing control: use noindex for that."
      />
      <StatusNotice message={msg} onDismiss={() => setMsg(null)} />
      {saved === null ? (
        <Loading />
      ) : (
        <>
          <Postbox title="robots.txt editor">
            <div style={{ display: "flex", border: "1px solid #8c8f94", borderRadius: 4, overflow: "hidden" }}>
              <div ref={gutter} aria-hidden="true" className="sa-mono" style={{ background: "#f6f7f7", color: "#a7aaad", padding: "6px 6px", textAlign: "right", lineHeight: 1.5, fontSize: 13, overflow: "hidden", userSelect: "none", height: `${Math.min(lines, 30) * 1.5 + 0.8}em` }}>
                {Array.from({ length: lines }, (_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
              <textarea
                aria-label="robots.txt content"
                className="sa-code-area"
                spellCheck={false}
                readOnly={!canEdit}
                style={{ border: 0, borderRadius: 0, minHeight: 0, height: `${Math.min(lines, 30) * 1.5 + 0.8}em`, resize: "vertical" }}
                value={content}
                onScroll={(e) => {
                  if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                }}
                onChange={(e) => {
                  setContent(e.target.value);
                  setReview(null);
                }}
              />
            </div>
            <p className="description">Disallow: /admin/, /seo-admin/ and /api/ are always added if missing.</p>
            {canEdit && (
              <div className="sa-row">
                <input type="text" aria-label="Change note" placeholder="Change note (what and why)" className="regular-text" value={note} onChange={(e) => setNote(e.target.value)} />
                <button type="button" className="button button-primary" disabled={!changed || busy} onClick={doReview}>
                  Review changes
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={!changed}
                  onClick={() => {
                    setContent(saved);
                    setReview(null);
                  }}
                >
                  Discard
                </button>
                <a className="button" href={`${siteUrl}/robots.txt`} target="_blank" rel="noopener">
                  View live ↗
                </a>
              </div>
            )}
            {review && (
              <div style={{ marginTop: 12 }}>
                {review.validation.errors.map((e, i) => (
                  <p key={`e${i}`} className="sa-red-text">
                    ✖ {e}
                  </p>
                ))}
                {review.validation.dangers.map((d, i) => (
                  <p key={`d${i}`} className="sa-red-text">
                    <strong>⚠ DANGER: {d}</strong>
                  </p>
                ))}
                {review.validation.warnings.map((w, i) => (
                  <p key={`w${i}`} className="sa-warnlist">
                    • {w}
                  </p>
                ))}
                {!review.validation.errors.length && !review.validation.dangers.length && !review.validation.warnings.length && <p style={{ color: "#00a32a" }}>✓ No problems found.</p>}
                <div className="sa-diff" aria-label="Changes">
                  {review.diff.map((l, i) => (
                    <div key={i} className={l.type === "add" ? "add" : l.type === "del" ? "del" : undefined}>
                      {l.type === "add" ? "+ " : l.type === "del" ? "− " : "  "}
                      {l.text}
                    </div>
                  ))}
                </div>
                {hasDanger && (
                  <p>
                    <label className="sa-label" htmlFor="robots-confirm">
                      Type CONFIRM to publish these dangerous rules
                    </label>
                    <input id="robots-confirm" type="text" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                  </p>
                )}
                <button type="button" className="button button-primary" disabled={busy || review.validation.errors.length > 0 || (hasDanger && confirm !== "CONFIRM")} onClick={publish}>
                  Save and publish this robots.txt
                </button>
              </div>
            )}
          </Postbox>

          <div className="sa-grid2">
            <Postbox title="Tester">
              <p className="description">Tests the text in the editor above, not the saved version.</p>
              <div className="sa-row">
                <input type="text" aria-label="Path" value={test.path} onChange={(e) => setTest({ ...test, path: e.target.value })} />
                <select aria-label="User agent" value={test.agent} onChange={(e) => setTest({ ...test, agent: e.target.value })}>
                  {TESTER_AGENTS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <button type="button" className="button" onClick={runTest}>
                  Test
                </button>
              </div>
              {testResult && <p className={testResult.startsWith("Blocked") || testResult.startsWith("Error") ? "sa-red-text" : ""}>{testResult}</p>}
            </Postbox>

            <Postbox title="AI crawlers">
              <p className="description">Each box adds or removes a &quot;User-agent / Disallow: /&quot; group in the editor. Review and save afterwards. Google-Extended only controls use in Google&apos;s AI models; it does not affect Google Search. Googlebot is never blocked here.</p>
              <ul className="sa-stack">
                {AI_CRAWLERS.map((a) => (
                  <li key={a}>
                    <label>
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={isAiCrawlerBlocked(content, a)}
                        onChange={(e) => {
                          setContent(setAiCrawlerBlocked(content, a, e.target.checked));
                          setReview(null);
                        }}
                      />{" "}
                      Block {a}
                    </label>
                  </li>
                ))}
              </ul>
            </Postbox>
          </div>

          <Postbox title="llms.txt (optional)">
            {!llms ? (
              <Loading />
            ) : (
              <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }}>
                <label>
                  <input type="checkbox" checked={llms.enabled} onChange={(e) => setLlms({ ...llms, enabled: e.target.checked })} /> Serve /llms.txt
                </label>
                <textarea aria-label="llms.txt content" className="sa-code-area" style={{ minHeight: 160, marginTop: 8 }} value={llms.content} onChange={(e) => setLlms({ ...llms, content: e.target.value })} />
                <label className="sa-label" htmlFor="gsc-genai">
                  Search Console &quot;Search generative AI&quot; setting
                </label>
                <select id="gsc-genai" value={llms.gscGenerativeSetting} onChange={(e) => setLlms({ ...llms, gscGenerativeSetting: e.target.value as Llms["gscGenerativeSetting"] })}>
                  <option value="not_recorded">Not recorded</option>
                  <option value="include">Include</option>
                  <option value="exclude">Exclude</option>
                </select>
                {llms.recordedAt && <span className="sa-muted"> Recorded {fmtDate(llms.recordedAt)}</span>}
                <p>
                  <button type="button" className="button button-primary" disabled={busy} onClick={saveLlms}>
                    Save AI &amp; llms.txt settings
                  </button>
                </p>
              </fieldset>
            )}
          </Postbox>

          <Postbox title="Version history">
            {versions.length === 0 ? (
              <p className="sa-muted">No saved versions yet.</p>
            ) : (
              <ul className="sa-stack">
                {versions.map((v) => (
                  <li key={v.id}>
                    {fmtDate(v.created_at)} · {v.user} · {v.note || <span className="sa-muted">no note</span>}
                    {v.active ? (
                      <strong> (active)</strong>
                    ) : (
                      canEdit && (
                        <>
                          {" "}
                          <button type="button" className="button-link" onClick={() => setRestore(v)}>
                            Restore
                          </button>
                        </>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Postbox>
        </>
      )}
      {restore && (
        <ConfirmModal title="Restore robots.txt version" confirmLabel="Restore" requireWord="CONFIRM" busy={busy} onCancel={() => setRestore(null)} onConfirm={() => doRestore(restore)}>
          <p>This version will be published immediately:</p>
          <pre>{restore.content}</pre>
        </ConfirmModal>
      )}
    </>
  );
}
