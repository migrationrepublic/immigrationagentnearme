"use client";

import { useEffect, useState } from "react";
import type { EditorPayload } from "@/modules/cms/core/types";
import { api, errorText } from "../api-client";
import { ConfirmModal, Postbox, relativeTime } from "../ui";

/** Revisions box (spec §7.4.6). */

interface Rev {
  id: number;
  revision_no: number;
  action: string;
  created_at: string;
  created_by_name: string;
}

const stamp = (iso: string) => {
  const d = new Date(iso);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const p = (n: number) => String(n).padStart(2, "0");
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} @ ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export function Revisions({ postId, version, onLoad, onNotice }: { postId: string; version: number; onLoad: (p: EditorPayload) => void; onNotice: (m: string) => void }) {
  const [revs, setRevs] = useState<Rev[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ no: number; payload: EditorPayload } | null>(null);

  useEffect(() => {
    let live = true;
    void api<{ revisions: Rev[] }>(`posts/${postId}/revisions`).then((r) => {
      if (!live) return;
      if (r.ok) setRevs(r.data.revisions);
      else setError(errorText(r.message));
    });
    return () => {
      live = false;
    };
  }, [postId, version]);

  async function open(no: number) {
    const r = await api<{ restorable: boolean; editorPayload: EditorPayload | null }>(`posts/${postId}/revisions/${no}`);
    if (!r.ok) return onNotice(errorText(r.message));
    if (!r.data.restorable || !r.data.editorPayload) return onNotice("Error: This older revision is partial and cannot be restored.");
    setPending({ no, payload: r.data.editorPayload });
  }

  return (
    <div id="revisions-box">
      <Postbox title="Revisions">
        {error && <p className="sa-red-text">{error}</p>}
        {!revs && !error && <p className="sa-muted">Loading…</p>}
        {revs && revs.length === 0 && <p className="sa-muted">No revisions yet.</p>}
        {revs && revs.length > 0 && (
          <ul className="sa-stack">
            {revs.map((r) => (
              <li key={r.id} className="sa-row" style={{ flexWrap: "nowrap" }}>
                <span aria-hidden="true" style={{ width: 24, height: 24, background: "#dcdcde", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11 }}>
                  {r.created_by_name.slice(0, 1).toUpperCase()}
                </span>
                <span>
                  {r.created_by_name}, {relativeTime(r.created_at)} (
                  <button type="button" className="button-link" onClick={() => open(r.revision_no)}>
                    {stamp(r.created_at)}
                  </button>
                  ) <span className="sa-muted">· {r.action}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Postbox>
      {pending && (
        <ConfirmModal
          title="Load revision"
          confirmLabel="Load revision"
          onCancel={() => setPending(null)}
          onConfirm={() => {
            onLoad(pending.payload);
            setPending(null);
            onNotice("Revision loaded into the editor. Click Update to keep it.");
          }}
        >
          <p>Load this revision into the editor? Nothing is saved until you click Update.</p>
        </ConfirmModal>
      )}
    </div>
  );
}
