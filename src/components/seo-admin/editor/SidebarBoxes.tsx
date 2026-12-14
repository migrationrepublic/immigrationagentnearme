"use client";

import { useEffect, useMemo, useState } from "react";
import type { ScoreSheet } from "@/modules/cms/core/seo-score";
import { scoreTooltip } from "@/modules/cms/core/seo-score";
import { scoreBand, STATUS_LABELS, type EditorPayload, type MediaItem, type PostStatus } from "@/modules/cms/core/types";
import { api, errorText } from "../api-client";
import { MediaFrame } from "../MediaLibrary";
import { fmtDate } from "../ui";
import type { AuthorLite, FeaturedLite, SetPayload, TermLite } from "./types";

// ── Publish ──────────────────────────────────────────────────────────────────
export function PublishBox({
  status,
  isNew,
  dirty,
  busy,
  canPublish,
  canTrash,
  revisionCount,
  publishedAt,
  scheduledAt,
  minorUpdate,
  sheet,
  locked,
  onMinorUpdate,
  onSaveDraft,
  onPreview,
  onPublish,
  onSubmitReview,
  onWorkflow,
}: {
  status: string;
  isNew: boolean;
  dirty: boolean;
  busy: string | null;
  canPublish: boolean;
  canTrash: boolean;
  revisionCount: number;
  publishedAt: string | null;
  scheduledAt: string | null;
  minorUpdate: boolean;
  sheet: ScoreSheet;
  locked: boolean;
  onMinorUpdate: (v: boolean) => void;
  onSaveDraft: () => void;
  onPreview: () => void;
  onPublish: () => void;
  onSubmitReview: () => void;
  onWorkflow: (kind: "schedule" | "unpublish" | "trash" | "duplicate") => void;
}) {
  const [statusOpen, setStatusOpen] = useState(false);
  const [visOpen, setVisOpen] = useState(false);
  const live = status === "published" || status === "scheduled";
  const band = scoreBand(sheet.total);
  const disabled = !!busy || locked;
  const label = STATUS_LABELS[status as PostStatus] ?? status;

  return (
    <>
      <div className="sa-pub-row sa-row" style={{ justifyContent: "space-between" }}>
        {status !== "published" ? (
          <button type="button" className="button" disabled={disabled} onClick={onSaveDraft}>
            {busy === "save" ? "Saving…" : status === "pending_review" ? "Save as Pending" : "Save Draft"}
          </button>
        ) : (
          <span />
        )}
        <button type="button" className="button" disabled={!!busy} onClick={onPreview}>
          {status === "published" ? "Preview Changes" : "Preview"}
        </button>
      </div>
      <div className="sa-pub-row">
        📌 Status: <strong>{label}</strong>{" "}
        {!isNew && (
          <button type="button" className="button-link" aria-expanded={statusOpen} onClick={() => setStatusOpen((o) => !o)}>
            Edit
          </button>
        )}
        {statusOpen && !isNew && (
          <ul className="sa-stack" style={{ margin: "6px 0 0 18px" }}>
            {status !== "pending_review" && status !== "published" && (
              <li>
                <button type="button" className="button-link" disabled={disabled} onClick={onSubmitReview}>
                  Submit for review
                </button>
              </li>
            )}
            {canPublish && status !== "published" && (
              <li>
                <button type="button" className="button-link" disabled={disabled} onClick={() => onWorkflow("schedule")}>
                  Schedule…
                </button>
              </li>
            )}
            {canPublish && status === "published" && (
              <li>
                <button type="button" className="button-link" disabled={disabled} onClick={() => onWorkflow("unpublish")}>
                  Unpublish…
                </button>
              </li>
            )}
            <li>
              <button type="button" className="button-link" disabled={!!busy} onClick={() => onWorkflow("duplicate")}>
                Duplicate
              </button>
            </li>
          </ul>
        )}
      </div>
      <div className="sa-pub-row">
        👁 Visibility: <strong>Public</strong>{" "}
        <button type="button" className="button-link" aria-expanded={visOpen} onClick={() => setVisOpen((o) => !o)}>
          Edit
        </button>
        {visOpen && (
          <div style={{ margin: "6px 0 0 18px" }}>
            <label>
              <input type="radio" checked readOnly /> Public
            </label>
            <p className="description">Only public posts are supported.</p>
            <button type="button" className="button button-small" onClick={() => setVisOpen(false)}>
              OK
            </button>
          </div>
        )}
      </div>
      {!isNew && (
        <div className="sa-pub-row">
          ⟲ Revisions: <strong>{revisionCount}</strong> <a href="#revisions-box">Browse</a>
        </div>
      )}
      <div className="sa-pub-row">
        📅{" "}
        {status === "scheduled" && scheduledAt ? (
          <>
            Scheduled for: <strong>{fmtDate(scheduledAt)}</strong>
          </>
        ) : publishedAt ? (
          <>
            Published on: <strong>{fmtDate(publishedAt)}</strong>
          </>
        ) : (
          <>
            Publish <strong>immediately</strong>
          </>
        )}{" "}
        {canPublish && !isNew && status !== "published" && (
          <button type="button" className="button-link" onClick={() => onWorkflow("schedule")}>
            Edit
          </button>
        )}
      </div>
      {live && (
        <div className="sa-pub-row">
          <label className="sa-switch">
            <input type="checkbox" checked={minorUpdate} onChange={(e) => onMinorUpdate(e.target.checked)} /> Lock Modified Date
          </label>
        </div>
      )}
      <div className="sa-pub-row" title={scoreTooltip(sheet)}>
        📈 SEO: <span className={`sa-score-text ${band}`}>{sheet.total} / 100</span>
      </div>
      <div className="sa-pub-foot">
        {canTrash && !isNew ? (
          <button type="button" className="button-link sa-danger" disabled={disabled} onClick={() => onWorkflow("trash")}>
            Move to Trash
          </button>
        ) : (
          <span />
        )}
        {canPublish ? (
          <button type="button" className="button button-primary" disabled={disabled} onClick={onPublish}>
            {busy === "publish" ? "Publishing…" : live ? (busy === "save" ? "Updating…" : "Update") : "Publish"}
          </button>
        ) : status === "pending_review" ? (
          <button type="button" className="button button-primary" disabled={disabled || !dirty} onClick={onSaveDraft}>
            Update
          </button>
        ) : (
          <button type="button" className="button button-primary" disabled={disabled} onClick={onSubmitReview}>
            Submit for Review
          </button>
        )}
      </div>
    </>
  );
}

// ── Format ───────────────────────────────────────────────────────────────────
const FORMATS = ["Standard", "Gallery", "Image", "Link", "Quote", "Video", "Audio", "Status", "Aside"];
export function FormatBox() {
  return (
    <ul className="sa-stack">
      {FORMATS.map((f) => (
        <li key={f} title={f === "Standard" ? undefined : "This site publishes standard posts only."}>
          <label>
            <input type="radio" name="post-format" checked={f === "Standard"} disabled={f !== "Standard"} readOnly /> {f}
          </label>
        </li>
      ))}
    </ul>
  );
}

// ── Categories ───────────────────────────────────────────────────────────────
export function CategoriesBox({ payload, set, categories, canManage, onCreated }: { payload: EditorPayload; set: SetPayload; categories: TermLite[]; canManage: boolean; onCreated: (t: TermLite) => void }) {
  const [tab, setTab] = useState<"all" | "used">("all");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const ordered = useMemo(() => {
    const out: (TermLite & { depth: number })[] = [];
    const walk = (pid: string | null, depth: number) => {
      for (const c of categories.filter((x) => (x.parent_id ?? null) === pid).sort((a, b) => a.name.localeCompare(b.name))) {
        out.push({ ...c, depth });
        walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    for (const c of categories) if (!out.some((o) => o.id === c.id)) out.push({ ...c, depth: 0 });
    return out;
  }, [categories]);
  const list = tab === "all" ? ordered : [...categories].sort((a, b) => b.count - a.count).slice(0, 10).map((c) => ({ ...c, depth: 0 }));

  const toggle = (id: string, on: boolean) => {
    const ids = on ? [...payload.categoryIds, id] : payload.categoryIds.filter((x) => x !== id);
    let primary = payload.primaryCategoryId;
    if (on && !primary) primary = id;
    if (!on && primary === id) primary = ids[0] ?? null;
    set({ categoryIds: ids, primaryCategoryId: primary });
  };

  async function add() {
    if (!name.trim()) return;
    const r = await api<{ item: TermLite }>("categories", { body: { name: name.trim(), parent_id: parent || null } });
    if (!r.ok) return setErr(errorText(r.message));
    setErr(null);
    onCreated({ ...r.data.item, count: 0 });
    set((p) => ({ categoryIds: [...p.categoryIds, r.data.item.id], primaryCategoryId: p.primaryCategoryId ?? r.data.item.id }));
    setName("");
    setParent("");
    setAdding(false);
  }

  return (
    <>
      <div className="sa-tabs" style={{ marginBottom: 6 }}>
        <button type="button" className={tab === "all" ? "sa-active" : undefined} onClick={() => setTab("all")}>
          All Categories
        </button>
        <button type="button" className={tab === "used" ? "sa-active" : undefined} onClick={() => setTab("used")}>
          Most Used
        </button>
      </div>
      <ul className="sa-checklist">
        {list.length === 0 && <li className="sa-muted">No categories yet.</li>}
        {list.map((c) => {
          const checked = payload.categoryIds.includes(c.id);
          return (
            <li key={c.id} style={{ paddingLeft: c.depth * 14 }}>
              <label style={{ flex: 1 }}>
                <input type="checkbox" checked={checked} onChange={(e) => toggle(c.id, e.target.checked)} /> {c.name}
              </label>
              {checked && (
                <label className="sa-muted" style={{ fontSize: 12 }}>
                  <input type="radio" name="primary-category" checked={payload.primaryCategoryId === c.id} onChange={() => set({ primaryCategoryId: c.id })} /> Primary
                </label>
              )}
            </li>
          );
        })}
      </ul>
      {canManage &&
        (adding ? (
          <div className="sa-stack" style={{ marginTop: 8 }}>
            <input type="text" aria-label="New category name" placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
            <select aria-label="Parent category" value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">— Parent Category —</option>
              {ordered.map((c) => (
                <option key={c.id} value={c.id}>
                  {"— ".repeat(c.depth)}
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" className="button" onClick={add}>
              Add New Category
            </button>
            {err && <p className="sa-red-text">{err}</p>}
          </div>
        ) : (
          <p>
            <button type="button" className="button-link" onClick={() => setAdding(true)}>
              + Add Category
            </button>
          </p>
        ))}
    </>
  );
}

// ── Tags ─────────────────────────────────────────────────────────────────────
export function TagsBox({ payload, set, tags, onCreated }: { payload: EditorPayload; set: SetPayload; tags: TermLite[]; onCreated: (t: TermLite) => void }) {
  const [input, setInput] = useState("");
  const [showUsed, setShowUsed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const chosen = payload.tagIds.map((id) => tags.find((t) => t.id === id)).filter(Boolean) as TermLite[];

  async function add() {
    const names = input
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!names.length) return;
    const ids = [...payload.tagIds];
    for (const n of names) {
      const existing = tags.find((t) => t.name.toLowerCase() === n.toLowerCase());
      if (existing) {
        if (!ids.includes(existing.id)) ids.push(existing.id);
        continue;
      }
      const r = await api<{ item: TermLite }>("tags", { body: { name: n } });
      if (!r.ok) {
        setErr(errorText(r.message));
        continue;
      }
      onCreated({ ...r.data.item, count: 0 });
      ids.push(r.data.item.id);
    }
    set({ tagIds: ids });
    setInput("");
  }

  return (
    <>
      <div className="sa-row" style={{ flexWrap: "nowrap" }}>
        <label className="sa-sr" htmlFor="new-tag">
          Add New Tag
        </label>
        <input
          id="new-tag"
          type="text"
          style={{ flex: 1, minWidth: 0 }}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void add();
            }
          }}
        />
        <button type="button" className="button" onClick={add}>
          Add
        </button>
      </div>
      <p className="description">Separate tags with commas</p>
      {err && <p className="sa-red-text">{err}</p>}
      <ul className="sa-row" style={{ marginTop: 6 }}>
        {chosen.map((t) => (
          <li key={t.id}>
            <button type="button" className="button-link" aria-label={`Remove tag ${t.name}`} onClick={() => set({ tagIds: payload.tagIds.filter((x) => x !== t.id) })}>
              ⊗
            </button>{" "}
            {t.name}
          </li>
        ))}
      </ul>
      <p>
        <button type="button" className="button-link" aria-expanded={showUsed} onClick={() => setShowUsed((s) => !s)}>
          Choose from the most used tags
        </button>
      </p>
      {showUsed && (
        <p>
          {[...tags]
            .sort((a, b) => b.count - a.count)
            .slice(0, 20)
            .map((t) => (
              <button key={t.id} type="button" className="button-link" style={{ marginRight: 8 }} onClick={() => !payload.tagIds.includes(t.id) && set({ tagIds: [...payload.tagIds, t.id] })}>
                {t.name}
              </button>
            ))}
        </p>
      )}
    </>
  );
}

// ── Author ───────────────────────────────────────────────────────────────────
export function AuthorBox({ payload, set, authors }: { payload: EditorPayload; set: SetPayload; authors: AuthorLite[] }) {
  return (
    <>
      <label className="sa-label" htmlFor="post-authors">
        Author(s)
      </label>
      <select
        id="post-authors"
        multiple
        size={Math.min(6, Math.max(3, authors.length))}
        style={{ width: "100%", height: "auto", backgroundImage: "none", padding: 4 }}
        value={payload.authorIds}
        onChange={(e) => set({ authorIds: Array.from(e.target.selectedOptions).map((o) => o.value) })}
      >
        {authors.map((a) => (
          <option key={a.id} value={a.id}>
            {a.display_name}
          </option>
        ))}
      </select>
      <p className="description">Hold Ctrl (Cmd on Mac) to choose more than one. No author shows the Editorial Team byline.</p>
      <label className="sa-label" htmlFor="post-reviewer">
        Reviewed by
      </label>
      <select id="post-reviewer" style={{ width: "100%" }} value={payload.reviewedBy ?? ""} onChange={(e) => set({ reviewedBy: e.target.value || null })}>
        <option value="">— Nobody —</option>
        {authors.map((a) => (
          <option key={a.id} value={a.id}>
            {a.display_name}
          </option>
        ))}
      </select>
    </>
  );
}

// ── Link suggestions ─────────────────────────────────────────────────────────
interface LinksData {
  incoming: { id: string; title: string; anchor: string }[];
  outgoing: { target_url: string; target_post_id: string | null; is_internal: boolean; anchor_text: string; last_status: number | null }[];
  suggestions: { id: string; title: string; url: string; reason: string; anchors: string[] }[];
}
export function LinksBox({ postId, version }: { postId: string | null; version: number }) {
  const [data, setData] = useState<LinksData | null>(null);
  const [similar, setSimilar] = useState<{ id: string; title: string; similarity: number }[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!postId) return;
    let live = true;
    void Promise.all([api<LinksData>(`posts/${postId}/links`), api<{ similar: typeof similar }>(`posts/${postId}/duplicates`)]).then(([l, d]) => {
      if (!live) return;
      if (l.ok) setData(l.data);
      else setErr(errorText(l.message));
      if (d.ok) setSimilar(d.data.similar);
    });
    return () => {
      live = false;
    };
  }, [postId, version]);

  if (!postId) {
    return <p className="sa-muted">We can&apos;t show any link suggestions for this post. Try selecting categories and tags for this post, and mark other posts as Pillar Content to make them show up here.</p>;
  }
  if (err) return <p className="sa-red-text">{err}</p>;
  if (!data) return <p className="sa-muted">Loading…</p>;
  return (
    <div className="sa-stack" style={{ fontSize: 12 }}>
      <div>
        <strong>Incoming internal links ({data.incoming.length})</strong>
        {data.incoming.length === 0 ? (
          <p className="sa-warnlist">⚠ Orphan: no published post links here yet.</p>
        ) : (
          <ul>
            {data.incoming.map((i) => (
              <li key={i.id}>
                <a href={`/seo-admin/blog/${i.id}`}>{i.title}</a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <strong>Outgoing links ({data.outgoing.length})</strong>
        <ul>
          {data.outgoing.map((o, i) => {
            const bad = (o.last_status ?? 0) >= 400;
            const redirect = (o.last_status ?? 0) >= 300 && (o.last_status ?? 0) < 400;
            return (
              <li key={i} style={{ overflowWrap: "anywhere" }} className={bad ? "sa-red-text" : undefined}>
                {o.is_internal ? "↪" : "↗"} {o.target_url}
                {o.last_status ? <span style={{ color: bad ? undefined : redirect ? "#996800" : "#646970" }}> ({o.last_status})</span> : null}
              </li>
            );
          })}
        </ul>
      </div>
      {similar.length > 0 && (
        <div>
          <strong>Similar content (possible duplicates)</strong>
          <ul>
            {similar.map((s) => (
              <li key={s.id}>
                <a href={`/seo-admin/blog/${s.id}`}>{s.title}</a> — {s.similarity}%
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <strong>Suggestions</strong>
        {data.suggestions.length === 0 ? (
          <p className="sa-muted">No suggestions yet. Add categories, tags and a focus keyword.</p>
        ) : (
          <ul className="sa-stack">
            {data.suggestions.map((s) => (
              <li key={s.id} style={{ overflowWrap: "anywhere" }}>
                <a href={s.url} target="_blank" rel="noopener">
                  {s.title}
                </a>
                <div className="sa-muted">{s.reason}</div>
                {s.anchors[0] && (
                  <div>
                    Anchor: <code>{s.anchors[0]}</code>
                  </div>
                )}
                <button
                  type="button"
                  className="button-link"
                  onClick={() => {
                    void navigator.clipboard?.writeText(s.url);
                  }}
                >
                  Copy URL
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ── Featured image ───────────────────────────────────────────────────────────
export function FeaturedBox({ featured, permissions, onPick, onRemove }: { featured: FeaturedLite | null; permissions: string[]; onPick: (m: MediaItem) => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {featured ? (
        <>
          <button type="button" className="sa-featured-btn" aria-label="Edit or update the featured image" onClick={() => setOpen(true)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
            <img src={featured.url} alt="" />
          </button>
          <p className="description">Click the image to edit or update</p>
          <button type="button" className="button-link sa-danger" onClick={onRemove}>
            Remove featured image
          </button>
        </>
      ) : (
        <button type="button" className="button-link" onClick={() => setOpen(true)}>
          Set featured image
        </button>
      )}
      {open && (
        <MediaFrame
          title="Featured image"
          buttonLabel="Set featured image"
          permissions={permissions}
          selectedId={featured?.id ?? null}
          onPick={(m) => {
            setOpen(false);
            onPick(m);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
