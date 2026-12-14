"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { scoreBand } from "@/modules/cms/core/types";

/** Shared WordPress-style building blocks for SEO Admin (spec §5.2). */

export function Notice({ type = "info", children, onDismiss }: { type?: "success" | "error" | "warning" | "info"; children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className={`notice notice-${type}`} role={type === "error" ? "alert" : "status"}>
      <div>{children}</div>
      {onDismiss && (
        <button type="button" className="notice-dismiss" aria-label="Dismiss this notice" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
}

/** A status message: starting with "Error" → error notice, otherwise success. */
export function StatusNotice({ message, onDismiss }: { message: string | null | undefined; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <Notice type={message.startsWith("Error") ? "error" : "success"} onDismiss={onDismiss}>
      <p>{message}</p>
    </Notice>
  );
}

export function PageHeader({ title, action, subtitle }: { title: string; action?: { href: string; label: string }; subtitle?: ReactNode }) {
  return (
    <>
      <h1 className="wp-heading-inline">{title}</h1>
      {action && (
        <a className="page-title-action" href={action.href}>
          {action.label}
        </a>
      )}
      <hr className="wp-header-end" />
      {subtitle && <p className="sa-subtitle">{subtitle}</p>}
    </>
  );
}

export function Postbox({
  title,
  children,
  flush,
  id,
  defaultClosed,
  onMoveUp,
  onMoveDown,
}: {
  title: ReactNode;
  children: ReactNode;
  flush?: boolean;
  id?: string;
  defaultClosed?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  const [closed, setClosed] = useState(!!defaultClosed);
  return (
    <div className={`postbox${closed ? " sa-closed" : ""}`} id={id}>
      <div className="postbox-header">
        <h2 className="hndle" onClick={() => setClosed((c) => !c)}>
          {title}
        </h2>
        <div className="handle-actions">
          {onMoveUp && (
            <button type="button" aria-label="Move up" onClick={onMoveUp}>
              ▲
            </button>
          )}
          {onMoveDown && (
            <button type="button" aria-label="Move down" onClick={onMoveDown}>
              ▼
            </button>
          )}
          <button type="button" aria-expanded={!closed} aria-label={closed ? "Expand panel" : "Collapse panel"} onClick={() => setClosed((c) => !c)}>
            {closed ? "▸" : "▾"}
          </button>
        </div>
      </div>
      {!closed && <div className={flush ? "inside sa-flush" : "inside"}>{children}</div>}
    </div>
  );
}

function useEscape(onClose: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose, active]);
}

export function Modal({ title, children, onClose, wide, actions }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; actions?: ReactNode }) {
  useEscape(onClose);
  return (
    <div className="sa-root-portal">
      <div className="sa-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className={`sa-modal${wide ? " sa-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
          <h2>{title}</h2>
          {children}
          {actions && <div className="sa-modal-actions">{actions}</div>}
        </div>
      </div>
    </div>
  );
}

/** Confirm dialog; `requireWord` keeps the confirm button disabled until it is typed. */
export function ConfirmModal({
  title,
  children,
  confirmLabel = "Confirm",
  danger,
  requireWord,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  children?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  requireWord?: string;
  busy?: boolean;
  onConfirm: (typed: string) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const ready = !requireWord || typed === requireWord;
  return (
    <Modal
      title={title}
      onClose={onCancel}
      actions={
        <>
          <button type="button" className="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className={danger ? "button button-danger" : "button button-primary"} disabled={!ready || busy} onClick={() => onConfirm(typed)}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      {children}
      {requireWord && (
        <p>
          <label className="sa-label" htmlFor="sa-confirm-word">
            Type {requireWord} to confirm
          </label>
          <input id="sa-confirm-word" type="text" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </p>
      )}
    </Modal>
  );
}

export function SidePanel({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEscape(onClose);
  return (
    <>
      <div className="sa-sidepanel-backdrop" onClick={onClose} />
      <aside className="sa-sidepanel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sa-sidepanel-header">
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="mf-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="sa-sidepanel-body">{children}</div>
      </aside>
    </>
  );
}

export function ScoreBadge({ score, title }: { score: number | null | undefined; title?: string }) {
  const band = scoreBand(score);
  return (
    <span className={`sa-score ${band}`} title={title}>
      {score === null || score === undefined ? "—" : `${score} / 100`}
    </span>
  );
}

export function Help({ text }: { text: string }) {
  return (
    <span className="sa-muted" title={text} aria-label={text} role="img" style={{ cursor: "help" }}>
      (?)
    </span>
  );
}

export const Loading = () => <p className="sa-muted">Loading…</p>;

export function Denied({ permission }: { permission: string }) {
  return (
    <Notice type="error">
      <p>
        You do not have permission to view this screen. It needs the &quot;{permission}&quot; permission.
      </p>
    </Notice>
  );
}

/** Postbox order persisted in localStorage; ignores a stored order that does not contain every id. */
export function useBoxOrder(key: string, defaults: string[]) {
  const [order, setOrder] = useState(defaults);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (Array.isArray(parsed) && parsed.length === defaults.length && defaults.every((d) => parsed.includes(d))) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage
        setOrder(parsed as string[]);
      }
    } catch {
      /* storage blocked */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const move = useCallback(
    (id: string, dir: -1 | 1) => {
      setOrder((cur) => {
        const i = cur.indexOf(id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= cur.length) return cur;
        const next = [...cur];
        [next[i], next[j]] = [next[j], next[i]];
        try {
          window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* storage blocked */
        }
        return next;
      });
    },
    [key]
  );
  return { order, move };
}

/** Debounced value. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Runs `fn` once on mount, ignoring results after unmount. */
export function useMounted() {
  const ref = useRef(true);
  useEffect(() => {
    ref.current = true;
    return () => {
      ref.current = false;
    };
  }, []);
  return ref;
}

// Formatting helpers live in ./format (server-safe) and are re-exported for client screens.
export { fmtBytes, fmtDate, monthLabel, relativeTime } from "./format";
