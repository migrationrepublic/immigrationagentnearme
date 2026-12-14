"use client";

import { useEffect, useRef, useState } from "react";
import { sanitizeInline } from "@/modules/cms/core/sanitizer";
import { api } from "../api-client";
import { cleanPastedHtml } from "../paste-clean";

/**
 * A small contentEditable field for block text (spec §7.4.2): B, I, U, S,
 * inline code, sup, sub, link, clear. Ctrl+B/I/K. The DOM is only rewritten
 * when the value changes from outside, so the caret never jumps.
 */

const GENERIC_ANCHORS = new Set(["click here", "read more", "here", "this link", "link", "more"]);
const BAD_SCHEME = /^\s*(javascript|data|vbscript):/i;

export function genericAnchors(html: string): string[] {
  const out: string[] = [];
  const re = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const t = m[1].replace(/<[^>]+>/g, "").trim().toLowerCase();
    if (GENERIC_ANCHORS.has(t)) out.push(t);
  }
  return out;
}

export function RichText({
  value,
  onChange,
  placeholder,
  label,
  singleLine,
  readOnly,
  onRichPaste,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  label: string;
  singleLine?: boolean;
  readOnly?: boolean;
  /** Called with cleaned HTML when block-level HTML is pasted; return true when handled. */
  onRichPaste?: (html: string, removed: string[]) => boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const savedRange = useRef<Range | null>(null);

  // Stored values are sanitized before they enter the DOM (no stored XSS in the
  // admin), and never rewritten while the field has focus (caret stays put).
  useEffect(() => {
    const el = ref.current;
    const safe = sanitizeInline(value);
    if (el && document.activeElement !== el && el.innerHTML !== safe) el.innerHTML = safe;
  }, [value]);

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const html = el.innerHTML === "<br>" ? "" : el.innerHTML;
    if (html !== value) onChange(html);
  };

  const exec = (cmd: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, arg);
    emit();
  };

  const wrap = (tag: string) => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const text = sel.toString().replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);
    exec("insertHTML", `<${tag}>${text}</${tag}>`);
  };

  const openLink = () => {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    setLinkOpen(true);
  };

  const applyLink = (href: string, newTab: boolean, rels: string[]) => {
    setLinkOpen(false);
    if (!href || BAD_SCHEME.test(href)) return;
    ref.current?.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    const text = sel && !sel.isCollapsed ? sel.toString() : href;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const rel = [...(newTab ? ["noopener"] : []), ...rels];
    exec(
      "insertHTML",
      `<a href="${esc(href)}"${newTab ? ' target="_blank"' : ""}${rel.length ? ` rel="${rel.join(" ")}"` : ""}>${esc(text)}</a>`
    );
  };

  return (
    <div>
      {focused && !readOnly && (
        <div className="sa-toolbar" onMouseDown={(e) => e.preventDefault()}>
          <button type="button" aria-label="Bold" title="Bold (Ctrl+B)" onClick={() => exec("bold")}>
            <b>B</b>
          </button>
          <button type="button" aria-label="Italic" title="Italic (Ctrl+I)" onClick={() => exec("italic")}>
            <i>I</i>
          </button>
          <button type="button" aria-label="Underline" onClick={() => exec("underline")}>
            <u>U</u>
          </button>
          <button type="button" aria-label="Strikethrough" onClick={() => exec("strikeThrough")}>
            <s>S</s>
          </button>
          <button type="button" aria-label="Inline code" onClick={() => wrap("code")}>
            {"</>"}
          </button>
          <button type="button" aria-label="Superscript" onClick={() => exec("superscript")}>
            x²
          </button>
          <button type="button" aria-label="Subscript" onClick={() => exec("subscript")}>
            x₂
          </button>
          <button type="button" aria-label="Link" title="Link (Ctrl+K)" onClick={openLink}>
            🔗
          </button>
          <button type="button" aria-label="Clear formatting" onClick={() => exec("removeFormat")}>
            ⌫
          </button>
        </div>
      )}
      {linkOpen && <LinkBar onApply={applyLink} onCancel={() => setLinkOpen(false)} withRel />}
      <div
        ref={ref}
        className="sa-rich"
        role="textbox"
        aria-label={label}
        aria-multiline={!singleLine}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        data-placeholder={placeholder ?? ""}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          emit();
        }}
        onInput={emit}
        onKeyDown={(e) => {
          const mod = e.ctrlKey || e.metaKey;
          if (mod && e.key.toLowerCase() === "k") {
            e.preventDefault();
            openLink();
          } else if (singleLine && e.key === "Enter") e.preventDefault();
        }}
        onPaste={(e) => {
          const html = e.clipboardData.getData("text/html");
          if (html) {
            e.preventDefault();
            const cleaned = cleanPastedHtml(html);
            const blocky = /<(p|h[1-6]|ul|ol|table|blockquote|pre|figure|img)\b/i.test(cleaned.html);
            if (blocky && onRichPaste?.(cleaned.html, cleaned.removed)) return;
            document.execCommand("insertHTML", false, cleaned.html.replace(/<\/?(p|h[1-6]|div)[^>]*>/gi, " "));
            emit();
            return;
          }
          const text = e.clipboardData.getData("text/plain");
          if (text) {
            e.preventDefault();
            document.execCommand("insertText", false, singleLine ? text.replace(/\s*\n\s*/g, " ") : text);
            emit();
          }
        }}
      />
    </div>
  );
}

/** Link bar: URL or a search of published posts; new tab; optional rel flags. */
export function LinkBar({ onApply, onCancel, withRel }: { onApply: (href: string, newTab: boolean, rels: string[]) => void; onCancel: () => void; withRel?: boolean }) {
  const [href, setHref] = useState("");
  const [newTab, setNewTab] = useState(false);
  const [rels, setRels] = useState<string[]>([]);
  const [results, setResults] = useState<{ id: string; title: string; url: string }[]>([]);
  const bad = BAD_SCHEME.test(href);
  const q = href.trim();
  const searchable = q.length >= 3 && !/^(https?:|\/|#|mailto:|tel:)/i.test(q);

  useEffect(() => {
    if (!searchable) return;
    const t = setTimeout(async () => {
      const r = await api<{ items: { id: string; title: string; url: string }[] }>(`posts?status=published&q=${encodeURIComponent(q)}`);
      if (r.ok) setResults(r.data.items.slice(0, 8));
    }, 300);
    return () => clearTimeout(t);
  }, [q, searchable]);
  const shown = searchable ? results : [];

  return (
    <div className="sa-linkbar" onMouseDown={(e) => e.target instanceof HTMLButtonElement && e.preventDefault()}>
      <label className="sa-sr" htmlFor="sa-link-url">
        Link URL
      </label>
      <input
        id="sa-link-url"
        type="text"
        autoFocus
        placeholder="Paste URL or type to search"
        value={href}
        onChange={(e) => setHref(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (!bad) onApply(href.trim(), newTab, rels);
          } else if (e.key === "Escape") onCancel();
        }}
        style={{ flex: 1, minWidth: 200 }}
      />
      <label className="sa-nowrap">
        <input type="checkbox" checked={newTab} onChange={(e) => setNewTab(e.target.checked)} /> Open in new tab
      </label>
      {withRel &&
        ["nofollow", "sponsored", "ugc"].map((r) => (
          <label key={r} className="sa-nowrap">
            <input type="checkbox" checked={rels.includes(r)} onChange={(e) => setRels((cur) => (e.target.checked ? [...cur, r] : cur.filter((x) => x !== r)))} /> {r}
          </label>
        ))}
      <button type="button" className="button button-primary button-small" disabled={!href.trim() || bad} onClick={() => onApply(href.trim(), newTab, rels)}>
        Add Link
      </button>
      <button type="button" className="button button-small" onClick={onCancel}>
        Cancel
      </button>
      {bad && <span className="sa-red-text">That kind of link is not allowed.</span>}
      {shown.length > 0 && (
        <ul style={{ flexBasis: "100%" }}>
          {shown.map((r) => (
            <li key={r.id}>
              <button type="button" className="button-link" onClick={() => onApply(r.url, newTab, rels)}>
                {r.title}
              </button>{" "}
              <span className="sa-muted">{r.url}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
