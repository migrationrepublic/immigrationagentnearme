"use client";

import { useCallback, useMemo, useState } from "react";
import { BLOCK_TYPES, blockIssues, headingWarnings, isVideoUrl, renderBlocksToHtml } from "@/modules/cms/core/blocks";
import type { Block, MediaItem } from "@/modules/cms/core/types";
import type { Design } from "@/modules/cms/core/blocks";
import { heroH1Text } from "@/modules/cms/core/templates";
import { MediaFrame } from "../MediaLibrary";
import { DesignSection } from "./DesignSection";
import { htmlToBlocks, newBlockId } from "../paste-clean";
import { genericAnchors, RichText } from "./RichText";

/** Block editor (spec §7.4.2). */

type Blocks = Block[];
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
const withId = (b: Block): Block => (b.id ? b : { ...b, id: newBlockId() });

function useHistory(blocks: Blocks, onChange: (b: Blocks) => void) {
  const [stack, setStack] = useState<{ past: Blocks[]; future: Blocks[]; at: number }>({ past: [], future: [], at: 0 });
  const commit = useCallback(
    (next: Blocks) => {
      const now = Date.now();
      setStack((s) => (now - s.at > 600 ? { past: [...s.past.slice(-49), blocks], future: [], at: now } : { ...s, at: now }));
      onChange(next);
    },
    [blocks, onChange]
  );
  const undo = () => {
    const prev = stack.past[stack.past.length - 1];
    if (!prev) return;
    setStack((s) => ({ past: s.past.slice(0, -1), future: [...s.future, blocks], at: 0 }));
    onChange(prev);
  };
  const redo = () => {
    const next = stack.future[stack.future.length - 1];
    if (!next) return;
    setStack((s) => ({ past: [...s.past, blocks], future: s.future.slice(0, -1), at: 0 }));
    onChange(next);
  };
  return { commit, undo, redo, canUndo: stack.past.length > 0, canRedo: stack.future.length > 0 };
}

export function BlockEditor({
  blocks: rawBlocks,
  onChange,
  isAdmin,
  permissions,
  focusKeyword,
  onNotice,
  footer,
  design = null,
  onHeroH1,
}: {
  blocks: Blocks;
  onChange: (b: Blocks) => void;
  isAdmin: boolean;
  permissions: string[];
  focusKeyword: string;
  onNotice: (msg: string) => void;
  footer: React.ReactNode;
  /** The content type's template design (pv / story), or null for blog posts. */
  design?: Design | null;
  /** Called with the hero's H1 text so "Custom H1" stays in sync. */
  onHeroH1?: (text: string) => void;
}) {
  // Blocks saved without an id get a STABLE key from their position (a random one
  // would remount them on every render); the first edit persists real ids.
  const blocks = useMemo(() => rawBlocks.map((b, i) => (b.id ? b : { ...b, id: `blk-${i}` })), [rawBlocks]);
  const h = useHistory(blocks, onChange);
  const [picker, setPicker] = useState<{ index: number; mode: "image" | "gallery" } | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const rendered = useMemo(() => renderBlocksToHtml(blocks), [blocks]);
  const warnings = useMemo(() => headingWarnings(rendered.headings, focusKeyword), [rendered.headings, focusKeyword]);
  const issues = useMemo(() => blockIssues(blocks), [blocks]);

  const update = (i: number, data: Record<string, unknown>) => h.commit(blocks.map((b, j) => (j === i ? { ...b, data: { ...b.data, ...data } } : b)));
  const replace = (i: number, next: Block[]) => h.commit([...blocks.slice(0, i), ...next.map(withId), ...blocks.slice(i + 1)]);
  const insert = (i: number, type: string) => {
    const def = BLOCK_TYPES.find((t) => t.type === type);
    if (!def) return;
    h.commit([...blocks.slice(0, i), { id: newBlockId(), type, data: def.defaults() }, ...blocks.slice(i)]);
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= blocks.length) return;
    const next = [...blocks];
    [next[i], next[j]] = [next[j], next[i]];
    h.commit(next);
  };
  const duplicate = (i: number) => h.commit([...blocks.slice(0, i + 1), { ...structuredClone(blocks[i]), id: newBlockId() }, ...blocks.slice(i + 1)]);
  const remove = (i: number) => h.commit(blocks.filter((_, j) => j !== i));

  const pasteInto = (i: number) => (html: string, removed: string[]) => {
    const converted = htmlToBlocks(html);
    if (!converted.length) return false;
    const current = blocks[i];
    const keep = current.type === "paragraph" && plain(str(current.data.text)) ? [current] : [];
    h.commit([...blocks.slice(0, i), ...keep, ...converted.map(withId), ...blocks.slice(i + 1)]);
    onNotice(`Pasted content was converted into ${converted.length} block(s)${removed.length ? `; removed ${removed.join(", ")}` : ""}.`);
    return true;
  };

  // Markdown shortcuts typed at the start of a paragraph.
  const paragraphChange = (i: number, html: string) => {
    const md = /^(#{1,4})(?:\s|&nbsp;)([\s\S]*)$/.exec(html);
    if (md) {
      if (md[1].length === 1) onNotice("A heading level 1 was converted to H2 (the post title is the only H1).");
      return replace(i, [{ type: "heading", data: { level: Math.max(2, md[1].length), text: md[2] } }]);
    }
    const ul = /^[-*](?:\s|&nbsp;)([\s\S]*)$/.exec(html);
    if (ul) return replace(i, [{ type: "list", data: { style: "unordered", items: [ul[1]] } }]);
    const ol = /^1\.(?:\s|&nbsp;)([\s\S]*)$/.exec(html);
    if (ol) return replace(i, [{ type: "list", data: { style: "ordered", items: [ol[1]] } }]);
    update(i, { text: html });
  };

  const onPick = (m: MediaItem) => {
    if (!picker) return;
    const b = blocks[picker.index];
    if (picker.mode === "image") update(picker.index, { url: m.url, alt: m.alt ?? "", width: m.width, height: m.height, mediaId: m.id, isDecorative: false });
    else update(picker.index, { images: [...arr<{ url: string; alt: string }>(b.data.images), { url: m.url, alt: m.alt ?? "", mediaId: m.id }] });
    setPicker(null);
  };

  const addSelect = (i: number) => (
    <div className="sa-add-block">
      <label className="sa-sr" htmlFor={`add-${i}`}>
        Add block
      </label>
      <select
        id={`add-${i}`}
        value=""
        onChange={(e) => {
          if (e.target.value) insert(i, e.target.value);
        }}
      >
        <option value="">+ Add block</option>
        {BLOCK_TYPES.filter((t) => (!t.adminOnly || isAdmin) && (!t.designOnly || !!design)).map((t) => (
          <option key={t.type} value={t.type}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="sa-editor-box sa-blocks">
      <div className="sa-toolbar">
        <button type="button" aria-label="Undo" title="Undo" disabled={!h.canUndo} onClick={h.undo}>
          ↶
        </button>
        <button type="button" aria-label="Redo" title="Redo" disabled={!h.canRedo} onClick={h.redo}>
          ↷
        </button>
        <span className="sa-spacer" />
        <span className="sa-muted" style={{ alignSelf: "center", fontSize: 12 }}>
          ~{rendered.wordCount} words · {rendered.readingTimeMin} min read (225 wpm) · {rendered.headings.length} headings
        </span>
      </div>
      {(warnings.length > 0 || issues.length > 0 || rendered.headings.length > 0) && (
        <div style={{ padding: "4px 10px" }}>
          <button type="button" className="button-link" aria-expanded={outlineOpen} onClick={() => setOutlineOpen((o) => !o)}>
            {outlineOpen ? "▾" : "▸"} Heading outline {warnings.length + issues.length ? `(⚠ ${warnings.length + issues.length})` : ""}
          </button>
          {outlineOpen && (
            <div>
              <ul>
                {rendered.headings.map((hd, i) => (
                  <li key={`${hd.id}-${i}`} style={{ paddingLeft: (hd.level - 2) * 16 }}>
                    H{hd.level}: {hd.text || <em className="sa-red-text">(empty)</em>}
                  </li>
                ))}
              </ul>
              {[...warnings, ...issues.map((x) => x.message)].map((w, i) => (
                <p key={i} className="sa-warnlist">
                  ⚠ {w}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
      {addSelect(0)}
      {blocks.map((b, i) => {
        const def = BLOCK_TYPES.find((t) => t.type === b.type);
        return (
          <div key={b.id} className="sa-block">
            <div className="sa-block-head">
              <strong>{def?.label ?? b.type}</strong>
              <span className="sa-spacer" />
              <button type="button" aria-label="Move block up" onClick={() => move(i, -1)} disabled={i === 0}>
                ↑
              </button>
              <button type="button" aria-label="Move block down" onClick={() => move(i, 1)} disabled={i === blocks.length - 1}>
                ↓
              </button>
              <button type="button" aria-label="Duplicate block" onClick={() => duplicate(i)} disabled={b.type === "custom_html" && !isAdmin}>
                ⧉
              </button>
              <button type="button" aria-label="Delete block" onClick={() => remove(i)} disabled={b.type === "custom_html" && !isAdmin}>
                🗑
              </button>
            </div>
            <div className="sa-block-body">
              <BlockFields
                block={b}
                isAdmin={isAdmin}
                design={design}
                set={(data) => {
                  update(i, data);
                  if (b.type === "hero" && typeof data.html === "string") onHeroH1?.(heroH1Text(data.html));
                }}
                onParagraph={(html) => paragraphChange(i, html)}
                onRichPaste={pasteInto(i)}
                onPick={(mode) => setPicker({ index: i, mode })}
                onReplace={(next) => replace(i, next)}
              />
            </div>
            {addSelect(i + 1)}
          </div>
        );
      })}
      {blocks.length === 0 && <p className="sa-muted" style={{ textAlign: "center" }}>Add a block to start writing.</p>}
      {footer}
      {picker && (
        <MediaFrame
          title={picker.mode === "image" ? "Select or Upload Media" : "Add to gallery"}
          buttonLabel="Select"
          permissions={permissions}
          selectedId={picker.mode === "image" ? (str(blocks[picker.index]?.data.mediaId) || null) : null}
          onPick={onPick}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

function ItemsEditor({ items, onChange, label }: { items: string[]; onChange: (items: string[]) => void; label: string }) {
  return (
    <div className="sa-stack">
      {items.map((it, i) => (
        <div key={i} className="sa-row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <RichText label={`${label} ${i + 1}`} value={it} singleLine onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))} placeholder={`${label} ${i + 1}`} />
          </div>
          <button type="button" className="button button-small" aria-label={`Remove ${label} ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="button button-small" onClick={() => onChange([...items, ""])}>
        + Add {label.toLowerCase()}
      </button>
    </div>
  );
}

function BlockFields({
  block,
  isAdmin,
  design,
  set,
  onParagraph,
  onRichPaste,
  onPick,
  onReplace,
}: {
  block: Block;
  isAdmin: boolean;
  design: Design | null;
  set: (data: Record<string, unknown>) => void;
  onParagraph: (html: string) => void;
  onRichPaste: (html: string, removed: string[]) => boolean;
  onPick: (mode: "image" | "gallery") => void;
  onReplace: (next: Block[]) => void;
}) {
  const d = block.data;
  const anchorWarn = (html: string) => {
    const g = genericAnchors(html);
    return g.length ? <p className="sa-warnlist">⚠ Use descriptive link text instead of &quot;{g[0]}&quot;.</p> : null;
  };
  switch (block.type) {
    case "paragraph":
      return (
        <>
          <RichText label="Paragraph" value={str(d.text)} onChange={onParagraph} onRichPaste={onRichPaste} placeholder="Type / or ## for a heading" />
          {anchorWarn(str(d.text))}
        </>
      );
    case "heading": {
      const text = str(d.text);
      return (
        <>
          <div className="sa-row">
            <label className="sa-sr" htmlFor={`lvl-${block.id}`}>
              Heading level
            </label>
            <select id={`lvl-${block.id}`} value={Number(d.level) || 2} onChange={(e) => set({ level: Number(e.target.value) })}>
              <option value={2}>H2</option>
              <option value={3}>H3</option>
              <option value={4}>H4</option>
            </select>
            <button
              type="button"
              className="button button-small"
              disabled={!plain(text) || /\?$/.test(plain(text))}
              onClick={() => set({ text: `What Is ${plain(text).replace(/[.:]+$/, "")}?` })}
            >
              Suggest question form
            </button>
            <input type="text" aria-label="Anchor id (optional)" placeholder="anchor-id (optional)" value={str(d.anchorId)} onChange={(e) => set({ anchorId: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} />
          </div>
          <RichText label="Heading" value={text} singleLine onChange={(v) => set({ text: v })} placeholder="Heading" />
          {!plain(text) && <p className="sa-warnlist">⚠ Empty heading: add text or remove the block before publishing.</p>}
          {plain(text).length > 90 && <p className="sa-warnlist">⚠ This heading is longer than 90 characters.</p>}
        </>
      );
    }
    case "list":
      return (
        <>
          <div className="sa-row" style={{ marginBottom: 6 }}>
            <select aria-label="List style" value={str(d.style) || "unordered"} onChange={(e) => set({ style: e.target.value })}>
              <option value="unordered">Bulleted</option>
              <option value="ordered">Numbered</option>
            </select>
            {d.style === "ordered" && (
              <input type="number" aria-label="Start number" min={1} style={{ width: 80 }} value={Number(d.start) || 1} onChange={(e) => set({ start: Number(e.target.value) || 1 })} />
            )}
          </div>
          <ItemsEditor label="Item" items={arr<string>(d.items)} onChange={(items) => set({ items })} />
        </>
      );
    case "table": {
      const rows = arr<string[]>(d.content).map((r) => arr<string>(r));
      const cols = Math.max(1, ...rows.map((r) => r.length));
      const setCell = (ri: number, ci: number, v: string) => set({ content: rows.map((r, i) => (i === ri ? Array.from({ length: cols }, (_, j) => (j === ci ? v : r[j] ?? "")) : r)) });
      return (
        <>
          <div className="sa-row" style={{ marginBottom: 6 }}>
            <label>
              <input type="checkbox" checked={d.withHeaderRow !== false} onChange={(e) => set({ withHeaderRow: e.target.checked })} /> Header row
            </label>
            <input type="text" aria-label="Table caption" placeholder="Caption (optional)" value={str(d.caption)} onChange={(e) => set({ caption: e.target.value })} />
            <button type="button" className="button button-small" onClick={() => set({ content: [...rows, Array(cols).fill("")] })}>
              + Row
            </button>
            <button type="button" className="button button-small" onClick={() => set({ content: rows.map((r) => [...r, ""]) })}>
              + Column
            </button>
            <button type="button" className="button button-small" disabled={rows.length <= 1} onClick={() => set({ content: rows.slice(0, -1) })}>
              − Row
            </button>
            <button type="button" className="button button-small" disabled={cols <= 1} onClick={() => set({ content: rows.map((r) => r.slice(0, cols - 1)) })}>
              − Column
            </button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="widefat">
              <tbody>
                {rows.map((r, ri) => (
                  <tr key={ri}>
                    {Array.from({ length: cols }, (_, ci) => (
                      <td key={ci} style={{ padding: 2 }}>
                        <input
                          type="text"
                          aria-label={`Row ${ri + 1} column ${ci + 1}`}
                          style={{ width: "100%", fontWeight: ri === 0 && d.withHeaderRow !== false ? 600 : 400 }}
                          value={r[ci] ?? ""}
                          onChange={(e) => setCell(ri, ci, e.target.value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(rows.length < 2 || cols < 2) && <p className="sa-warnlist">⚠ A table should have at least 2 rows and 2 columns.</p>}
        </>
      );
    }
    case "image": {
      const url = str(d.url);
      return (
        <div className="sa-stack">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- editor preview
            <img src={url} alt="" style={{ maxWidth: "100%", maxHeight: 260, display: "block" }} />
          ) : (
            <p className="sa-muted">No image selected.</p>
          )}
          <div className="sa-row">
            <button type="button" className="button" onClick={() => onPick("image")}>
              {url ? "Replace image" : "Choose image"}
            </button>
            <label>
              <input type="checkbox" checked={!!d.isDecorative} onChange={(e) => set({ isDecorative: e.target.checked, ...(e.target.checked ? { alt: "" } : {}) })} /> Decorative (no alt text needed)
            </label>
          </div>
          <input type="text" aria-label="Alt text (optional)" placeholder="Alt text (optional)" className="large-text" disabled={!!d.isDecorative} value={str(d.alt)} onChange={(e) => set({ alt: e.target.value })} />
          <input type="text" aria-label="Caption" placeholder="Caption (optional)" className="large-text" value={str(d.caption)} onChange={(e) => set({ caption: e.target.value })} />
        </div>
      );
    }
    case "gallery": {
      const images = arr<{ url: string; alt: string; mediaId?: string }>(d.images);
      return (
        <div className="sa-stack">
          <div className="mf-grid">
            {images.map((im, i) => (
              <div key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element -- editor preview */}
                <img src={im.url} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", display: "block" }} />
                <input type="text" aria-label={`Alt text for image ${i + 1} (optional)`} placeholder="Alt text (optional)" style={{ width: "100%" }} value={im.alt} onChange={(e) => set({ images: images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)) })} />
                <button type="button" className="button-link sa-danger" onClick={() => set({ images: images.filter((_, j) => j !== i) })}>
                  Remove
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="button" onClick={() => onPick("gallery")}>
            + Add image
          </button>
        </div>
      );
    }
    case "quote":
      return (
        <>
          <RichText label="Quote" value={str(d.text)} onChange={(v) => set({ text: v })} placeholder="Quote" />
          <input type="text" aria-label="Citation" placeholder="Citation (optional)" className="large-text" value={str(d.caption)} onChange={(e) => set({ caption: e.target.value })} />
        </>
      );
    case "callout":
      return (
        <div className="sa-stack">
          <div className="sa-row">
            <select aria-label="Callout tone" value={str(d.tone) || "info"} onChange={(e) => set({ tone: e.target.value })}>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="success">Success</option>
            </select>
            <input type="text" aria-label="Callout title" placeholder="Title (optional)" value={str(d.title)} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <RichText label="Callout text" value={str(d.text)} onChange={(v) => set({ text: v })} placeholder="Note text" />
        </div>
      );
    case "key_takeaways":
      return (
        <div className="sa-stack">
          <input type="text" aria-label="Title" className="large-text" value={str(d.title)} onChange={(e) => set({ title: e.target.value })} />
          <ItemsEditor label="Takeaway" items={arr<string>(d.items)} onChange={(items) => set({ items })} />
        </div>
      );
    case "faq": {
      const items = arr<{ question: string; answer: string }>(d.items);
      const seen = new Map<string, number>();
      items.forEach((it) => seen.set(plain(it.question).toLowerCase(), (seen.get(plain(it.question).toLowerCase()) ?? 0) + 1));
      return (
        <div className="sa-stack">
          {design && <input type="text" aria-label="FAQ label (small text above the heading)" placeholder="Label above the heading, e.g. Common Questions" className="large-text" value={str(d.label)} onChange={(e) => set({ label: e.target.value })} />}
          <input type="text" aria-label="FAQ heading" className="large-text" value={str(d.heading)} onChange={(e) => set({ heading: e.target.value })} />
          {items.map((it, i) => {
            const q = plain(it.question);
            return (
              <div key={i} style={{ borderLeft: "3px solid #dcdcde", paddingLeft: 8 }}>
                <div className="sa-row" style={{ flexWrap: "nowrap" }}>
                  <input type="text" aria-label={`Question ${i + 1}`} placeholder={`Question ${i + 1}`} style={{ flex: 1 }} value={it.question} onChange={(e) => set({ items: items.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) })} />
                  <button type="button" className="button button-small" aria-label={`Remove question ${i + 1}`} onClick={() => set({ items: items.filter((_, j) => j !== i) })}>
                    ✕
                  </button>
                </div>
                {q && (q.length < 5 || q.length > 150) && <p className="sa-warnlist">⚠ A question should be 5–150 characters.</p>}
                {q && (seen.get(q.toLowerCase()) ?? 0) > 1 && <p className="sa-warnlist">⚠ This question is repeated.</p>}
                <RichText label={`Answer ${i + 1}`} value={it.answer} onChange={(v) => set({ items: items.map((x, j) => (j === i ? { ...x, answer: v } : x)) })} placeholder="Answer" />
              </div>
            );
          })}
          <button type="button" className="button button-small" onClick={() => set({ items: [...items, { question: "", answer: "" }] })}>
            + Add question
          </button>
        </div>
      );
    }
    case "steps": {
      const steps = arr<{ name: string; text: string }>(d.steps);
      return (
        <div className="sa-stack">
          <input type="text" aria-label="Steps title" className="large-text" value={str(d.title)} onChange={(e) => set({ title: e.target.value })} />
          {steps.map((s, i) => (
            <div key={i} style={{ borderLeft: "3px solid #dcdcde", paddingLeft: 8 }}>
              <div className="sa-row" style={{ flexWrap: "nowrap" }}>
                <input type="text" aria-label={`Step ${i + 1} name`} placeholder={`Step ${i + 1} name`} style={{ flex: 1 }} value={s.name} onChange={(e) => set({ steps: steps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                <button type="button" className="button button-small" aria-label={`Remove step ${i + 1}`} onClick={() => set({ steps: steps.filter((_, j) => j !== i) })}>
                  ✕
                </button>
              </div>
              <RichText label={`Step ${i + 1} description`} value={s.text} onChange={(v) => set({ steps: steps.map((x, j) => (j === i ? { ...x, text: v } : x)) })} placeholder="What to do" />
            </div>
          ))}
          <button type="button" className="button button-small" onClick={() => set({ steps: [...steps, { name: "", text: "" }] })}>
            + Add step
          </button>
        </div>
      );
    }
    case "toc":
      return <p className="sa-muted">A table of contents is generated here from the H2–H4 headings.</p>;
    case "code":
      return (
        <div className="sa-stack">
          <input type="text" aria-label="Language" placeholder="Language (optional)" value={str(d.language)} onChange={(e) => set({ language: e.target.value })} />
          <textarea className="sa-code-area" style={{ minHeight: 120 }} aria-label="Code" value={str(d.code)} onChange={(e) => set({ code: e.target.value })} />
        </div>
      );
    case "video": {
      const url = str(d.url);
      return (
        <div className="sa-stack">
          <input type="url" aria-label="Video URL" placeholder="https://www.youtube.com/watch?v=…" className="large-text" value={url} onChange={(e) => set({ url: e.target.value })} />
          {url && !isVideoUrl(url) && <p className="sa-warnlist">⚠ Only YouTube and Vimeo links are supported.</p>}
          <input type="text" aria-label="Video title" placeholder="Title" className="large-text" value={str(d.title)} onChange={(e) => set({ title: e.target.value })} />
        </div>
      );
    }
    case "divider":
      return <hr />;
    case "button":
      return (
        <div className="sa-row">
          <input type="text" aria-label="Button text" placeholder="Button text" value={str(d.text)} onChange={(e) => set({ text: e.target.value })} />
          <input type="url" aria-label="Button link" placeholder="https://… or /page/" style={{ flex: 1 }} value={str(d.url)} onChange={(e) => set({ url: e.target.value })} />
        </div>
      );
    case "page_style":
      return (
        <p className="sa-muted">
          Page CSS imported from WordPress ({str(d.css).length.toLocaleString()} characters). It is kept as-is so this page looks exactly like the original, and it only applies to this page.
        </p>
      );
    case "hero":
    case "section":
      return design ? (
        <DesignSection html={str(d.html)} design={design} hero={block.type === "hero"} onChange={(html) => set({ html })} />
      ) : (
        <p className="sa-muted">This design block belongs to a template content type. It is preserved as-is.</p>
      );
    case "custom_html":
    case "raw_html": {
      const html = str(d.html);
      if (!isAdmin) {
        return (
          <p className="sa-muted">
            This block contains custom HTML ({html.length} characters) and can only be edited by an Admin or SEO Manager. It is preserved as-is.
          </p>
        );
      }
      return (
        <>
          <textarea className="sa-code-area" style={{ minHeight: 140 }} aria-label="Custom HTML" value={html} onChange={(e) => set({ html: e.target.value })} />
          {block.type === "raw_html" && (
            <button type="button" className="button button-small" onClick={() => onReplace(htmlToBlocks(html))}>
              Convert to blocks
            </button>
          )}
        </>
      );
    }
    default:
      return <p className="sa-muted">This block type (&quot;{block.type}&quot;) is not editable here. It is preserved as-is.</p>;
  }
}
