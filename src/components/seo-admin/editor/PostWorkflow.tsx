"use client";

import { useState } from "react";
import { Modal } from "../ui";

/** Workflow dialogs (spec §7.4.5, §7.4.7). */

export interface PrepublishIssue {
  code: string;
  message: string;
}

export function PrepublishModal({
  blocking,
  warnings,
  busy,
  onBack,
  onAcknowledge,
}: {
  blocking: PrepublishIssue[];
  warnings: PrepublishIssue[];
  busy: boolean;
  onBack: () => void;
  onAcknowledge: () => void;
}) {
  return (
    <Modal
      title="Pre-Publish Verification Checks"
      wide
      onClose={onBack}
      actions={
        <>
          <button type="button" className="button" onClick={onBack}>
            Go Back &amp; Fix
          </button>
          {blocking.length === 0 && (
            <button type="button" className="button button-primary" disabled={busy} onClick={onAcknowledge}>
              {busy ? "Publishing…" : "Acknowledge & Publish Anyway"}
            </button>
          )}
        </>
      }
    >
      {blocking.length > 0 && (
        <>
          <h3 className="sa-red-text">Blocking Errors (Must fix before publishing)</h3>
          <ul style={{ listStyle: "disc", paddingLeft: "1.4em" }}>
            {blocking.map((b) => (
              <li key={b.code + b.message} className="sa-red-text">
                {b.message}
              </li>
            ))}
          </ul>
        </>
      )}
      {warnings.length > 0 && (
        <>
          <h3 style={{ marginTop: 12, color: "#996800" }}>Warnings (Recommended to review)</h3>
          <ul style={{ listStyle: "disc", paddingLeft: "1.4em" }}>
            {warnings.map((w) => (
              <li key={w.code + w.message}>{w.message}</li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

function toLocalInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ScheduleModal({ current, busy, onCancel, onSchedule }: { current: string | null; busy: boolean; onCancel: () => void; onSchedule: (iso: string) => void }) {
  const [value, setValue] = useState(() => toLocalInput(current));
  const [openedAt] = useState(() => Date.now());
  const date = new Date(value);
  const valid = !Number.isNaN(date.getTime()) && date.getTime() > openedAt;
  return (
    <Modal
      title="Schedule"
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="button button-primary" disabled={!valid || busy} onClick={() => onSchedule(date.toISOString())}>
            {busy ? "Scheduling…" : "Schedule"}
          </button>
        </>
      }
    >
      <label className="sa-label" htmlFor="sa-publish-at">
        Publish at (your local time)
      </label>
      <input id="sa-publish-at" type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
      {!valid && <p className="sa-red-text">Choose a date and time in the future.</p>}
      <p className="description">The same checks as a normal publish run at the scheduled time. The post is published by the scheduler, so it can go live a few minutes late.</p>
    </Modal>
  );
}

/** Unpublish (404/410/301) or Move to Trash (410/301). */
export function RemovalModal({
  kind,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: "unpublish" | "trash";
  busy: boolean;
  onCancel: () => void;
  onConfirm: (behavior: "404" | "410" | "301", target: string) => void;
}) {
  const [behavior, setBehavior] = useState<"404" | "410" | "301">(kind === "trash" ? "410" : "404");
  const [target, setTarget] = useState("");
  const needsTarget = behavior === "301";
  const options: ["404" | "410" | "301", string][] =
    kind === "unpublish"
      ? [
          ["404", "404 Not found (temporary removal)"],
          ["410", "410 Gone (permanent removal)"],
          ["301", "301 Redirect to another page"],
        ]
      : [
          ["410", "410 Gone (permanent removal)"],
          ["301", "301 Redirect to another page"],
        ];
  return (
    <Modal
      title={kind === "unpublish" ? "Unpublish" : "Move to Trash"}
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={kind === "trash" ? "button button-danger" : "button button-primary"} disabled={busy || (needsTarget && !target.trim())} onClick={() => onConfirm(behavior, target.trim())}>
            {busy ? "Working…" : kind === "unpublish" ? "Unpublish" : "Move to Trash"}
          </button>
        </>
      }
    >
      <p>What should visitors and search engines get at this post&apos;s address?</p>
      <div className="sa-stack">
        {options.map(([v, l]) => (
          <label key={v}>
            <input type="radio" name="sa-removal" value={v} checked={behavior === v} onChange={() => setBehavior(v)} /> {l}
          </label>
        ))}
      </div>
      {needsTarget && (
        <>
          <label className="sa-label" htmlFor="sa-redirect-target">
            Redirect to
          </label>
          <input id="sa-redirect-target" type="text" className="large-text" placeholder="/another-page/ or https://…" value={target} onChange={(e) => setTarget(e.target.value)} />
        </>
      )}
    </Modal>
  );
}
