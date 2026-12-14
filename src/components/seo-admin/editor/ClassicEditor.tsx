"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sanitizeHtml } from "@/modules/cms/core/sanitizer";
import type { MediaItem } from "@/modules/cms/core/types";
import { MediaFrame } from "../MediaLibrary";
import { cleanPastedHtml } from "../paste-clean";
import { LinkBar } from "./RichText";

/** WordPress classic (TinyMCE-like) editor (spec §7.4.1). The body is one raw_html block. */

const FORMATS: [string, string][] = [
  ["p", "Paragraph"],
  ["h1", "Heading 1"],
  ["h2", "Heading 2"],
  ["h3", "Heading 3"],
  ["h4", "Heading 4"],
  ["h5", "Heading 5"],
  ["h6", "Heading 6"],
  ["pre", "Preformatted"],
];
const BAD_SCHEME = /^\s*(javascript|data|vbscript):/i;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function TB({ label, title, on, onClick, children }: { label: string; title?: string; on?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={title ?? label} className={on ? "sa-on" : undefined} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

export function ClassicEditor({
  html,
  onChange,
  permissions,
  onNotice,
  footer,
}: {
  html: string;
  onChange: (html: string) => void;
  permissions: string[];
  onNotice: (msg: string) => void;
  footer: React.ReactNode;
}) {
  const [mode, setMode] = useState<"visual" | "code">("visual");
  const [state, setState] = useState({ bold: false, italic: false, underline: false, strike: false, block: "p" });
  const [linkOpen, setLinkOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);

  // Keep the DOM in sync with outside changes without moving the caret.
  // Sanitized before it enters the DOM (no stored XSS in the admin); never
  // rewritten while the editor has focus, so the caret does not jump.
  useEffect(() => {
    const el = ref.current;
    if (mode !== "visual" || !el || document.activeElement === el) return;
    const safe = sanitizeHtml(html);
    if (el.innerHTML !== safe) el.innerHTML = safe;
  }, [html, mode]);

  const emit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const v = el.innerHTML === "<br>" ? "" : el.innerHTML;
    if (v !== html) onChange(v);
  }, [html, onChange]);

  const refreshState = useCallback(() => {
    try {
      const block = String(document.queryCommandValue("formatBlock") || "p").toLowerCase().replace(/[<>]/g, "");
      setState({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        strike: document.queryCommandState("strikeThrough"),
        block: FORMATS.some(([t]) => t === block) ? block : "p",
      });
    } catch {
      /* not focused */
    }
  }, []);

  useEffect(() => {
    document.addEventListener("selectionchange", refreshState);
    return () => document.removeEventListener("selectionchange", refreshState);
  }, [refreshState]);

  const saveRange = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
  };
  const restoreRange = () => {
    ref.current?.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
  };

  const exec = (cmd: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, arg);
    emit();
    refreshState();
  };

  const insertMedia = (m: MediaItem) => {
    setMediaOpen(false);
    restoreRange();
    const dims = m.width && m.height ? ` width="${m.width}" height="${m.height}"` : "";
    document.execCommand("insertHTML", false, `<figure><img src="${esc(m.url)}" alt="${esc(m.alt ?? "")}"${dims} loading="lazy"></figure><p><br></p>`);
    emit();
  };

  const applyLink = (href: string, newTab: boolean) => {
    setLinkOpen(false);
    if (!href || BAD_SCHEME.test(href)) return;
    restoreRange();
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      document.execCommand("createLink", false, href);
      if (newTab) {
        const a = sel.anchorNode?.parentElement?.closest("a");
        if (a) {
          a.setAttribute("target", "_blank");
          a.setAttribute("rel", "noopener");
        }
      }
    } else {
      document.execCommand("insertHTML", false, `<a href="${esc(href)}"${newTab ? ' target="_blank" rel="noopener"' : ""}>${esc(href)}</a>`);
    }
    emit();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      saveRange();
      setLinkOpen(true);
      return;
    }
    if (e.shiftKey && e.altKey && /^[1-7]$/.test(e.key)) {
      e.preventDefault();
      const n = Number(e.key);
      exec("formatBlock", n === 7 ? "p" : `h${n}`);
    }
  };

  return (
    <div className={`sa-editor-box${fullscreen ? " sa-fullscreen" : ""}`}>
      <div className="sa-editor-head">
        <button
          type="button"
          className="button button-small"
          style={{ marginBottom: 6 }}
          onClick={() => {
            saveRange();
            setMediaOpen(true);
          }}
        >
          🖼 Add Media
        </button>
        <div className="sa-editor-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "visual"} className={mode === "visual" ? "sa-active" : undefined} onClick={() => setMode("visual")}>
            Visual
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "code"}
            className={mode === "code" ? "sa-active" : undefined}
            onClick={() => {
              emit();
              setMode("code");
            }}
          >
            Code
          </button>
        </div>
      </div>
      {mode === "visual" ? (
        <>
          <div className="sa-toolbar" onMouseDown={(e) => e.target instanceof HTMLButtonElement && e.preventDefault()}>
            <label className="sa-sr" htmlFor="sa-format">
              Paragraph format
            </label>
            <select id="sa-format" value={state.block} onChange={(e) => exec("formatBlock", e.target.value)} title="Shift+Alt+1…7">
              {FORMATS.map(([t, l]) => (
                <option key={t} value={t}>
                  {l}
                </option>
              ))}
            </select>
            <TB label="Bold" title="Bold (Ctrl+B)" on={state.bold} onClick={() => exec("bold")}><b>B</b></TB>
            <TB label="Italic" title="Italic (Ctrl+I)" on={state.italic} onClick={() => exec("italic")}><i>I</i></TB>
            <TB label="Underline" on={state.underline} onClick={() => exec("underline")}><u>U</u></TB>
            <TB label="Strikethrough" on={state.strike} onClick={() => exec("strikeThrough")}><s>S</s></TB>
            <TB label="Bulleted list" onClick={() => exec("insertUnorderedList")}>•≡</TB>
            <TB label="Numbered list" onClick={() => exec("insertOrderedList")}>1≡</TB>
            <TB label="Blockquote" onClick={() => exec("formatBlock", "blockquote")}>❝</TB>
            <TB label="Align left" onClick={() => exec("justifyLeft")}>⯇</TB>
            <TB label="Align center" onClick={() => exec("justifyCenter")}>≡</TB>
            <TB label="Align right" onClick={() => exec("justifyRight")}>⯈</TB>
            <TB
              label="Insert/edit link"
              title="Insert/edit link (Ctrl+K)"
              onClick={() => {
                saveRange();
                setLinkOpen(true);
              }}
            >
              🔗
            </TB>
            <TB label="Remove link" onClick={() => exec("unlink")}>⛓</TB>
            <TB label="Horizontal line" onClick={() => exec("insertHorizontalRule")}>―</TB>
            <TB label="Clear formatting" onClick={() => exec("removeFormat")}>⌫</TB>
            <TB label="Undo" onClick={() => exec("undo")}>↶</TB>
            <TB label="Redo" onClick={() => exec("redo")}>↷</TB>
            <span className="sa-spacer" />
            <TB label={fullscreen ? "Exit distraction-free mode" : "Distraction-free mode"} on={fullscreen} onClick={() => setFullscreen((f) => !f)}>⛶</TB>
          </div>
          {linkOpen && <LinkBar onApply={(h, t) => applyLink(h, t)} onCancel={() => setLinkOpen(false)} />}
          <div
            ref={ref}
            className="sa-surface"
            role="textbox"
            aria-multiline="true"
            aria-label="Post content"
            contentEditable
            suppressContentEditableWarning
            onInput={emit}
            onBlur={() => {
              saveRange();
              emit();
            }}
            onKeyUp={refreshState}
            onMouseUp={refreshState}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text/html");
              if (!pasted) return;
              e.preventDefault();
              const cleaned = cleanPastedHtml(pasted);
              document.execCommand("insertHTML", false, cleaned.html);
              emit();
              if (cleaned.removed.length) onNotice(`Pasted content was cleaned: removed ${cleaned.removed.join(", ")}.`);
            }}
          />
        </>
      ) : (
        <textarea
          className="sa-code-area"
          aria-label="Post content (HTML)"
          style={{ minHeight: 420, border: 0, borderRadius: 0, padding: 16 }}
          value={html}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {footer}
      {mediaOpen && <MediaFrame title="Add media" buttonLabel="Insert into post" permissions={permissions} onPick={insertMedia} onClose={() => setMediaOpen(false)} />}
    </div>
  );
}
