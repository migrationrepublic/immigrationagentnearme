"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaItem } from "@/modules/cms/core/types";
import { api, errorText } from "./api-client";
import { ConfirmModal, fmtBytes, fmtDate, monthLabel, useDebounced } from "./ui";

/** The WordPress media modal and library (spec §7.16). */

const PAGE = 80;
const readable = (filename: string) =>
  filename
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());

/**
 * Vercel rejects request bodies over 4.5 MB, so larger photos are scaled down
 * (longest edge 2560 px, the same limit the server applies) in the browser
 * before upload. The server then optimizes the result as usual.
 */
const UPLOAD_LIMIT = 4 * 1024 * 1024;
async function fitForUpload(file: File): Promise<File> {
  if (file.size <= UPLOAD_LIMIT || !/^image\/(jpeg|png|webp|avif)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
  const bmp = await createImageBitmap(file); // applies EXIF orientation
  const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  for (const quality of [0.92, 0.85, 0.75]) {
    let blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", quality));
    if (blob && blob.type !== "image/webp") blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality)); // Safari
    if (blob && blob.size <= UPLOAD_LIMIT) {
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + "." + ext, { type: blob.type });
    }
  }
  return file; // the server answers with a clear "too large" message
}

interface ListResult {
  items: MediaItem[];
  total: number;
  months: string[];
}

export function MediaBrowser({
  permissions,
  selectedId,
  onSelect,
  onConfirm,
  startTab = "library",
}: {
  permissions: string[];
  selectedId?: string | null;
  onSelect?: (item: MediaItem | null) => void;
  onConfirm?: (item: MediaItem) => void;
  startTab?: "upload" | "library";
}) {
  const canUpload = permissions.includes("media.upload");
  const canEdit = permissions.includes("media.edit");
  const canDelete = permissions.includes("media.delete");
  const [tab, setTab] = useState<"upload" | "library">(canUpload ? startTab : "library");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState("");
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [wantId, setWantId] = useState<string | null>(selectedId ?? null);
  const [uploadState, setUploadState] = useState<string | null>(null);
  const [optimizedNote, setOptimizedNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (offset: number) => {
      setLoading(true);
      const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
      if (dq.trim()) p.set("q", dq.trim());
      if (month) p.set("m", month);
      const r = await api<ListResult>(`media?${p}`);
      setLoading(false);
      if (!r.ok) return setError(errorText(r.message));
      setError(null);
      setItems((cur) => (offset ? [...cur, ...r.data.items] : r.data.items));
      setTotal(r.data.total);
      setMonths(r.data.months);
    },
    [dq, month]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch on filter change
    void load(0);
  }, [load]);

  // Pre-select the caller's item once it is loaded (or fetch it directly).
  useEffect(() => {
    if (!wantId) return;
    const found = items.find((i) => i.id === wantId);
    if (found) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync the initial selection
      setSelected(found);
      setWantId(null);
      onSelect?.(found);
    } else if (!loading) {
      void api<{ item: MediaItem }>(`media/${wantId}`).then((r) => {
        if (r.ok) {
          setSelected(r.data.item);
          onSelect?.(r.data.item);
        }
        setWantId(null);
      });
    }
  }, [items, wantId, loading, onSelect]);

  function choose(item: MediaItem) {
    const next = selected?.id === item.id ? null : item;
    setSelected(next);
    onSelect?.(next);
  }

  async function upload(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    let last: MediaItem | null = null;
    const errors: string[] = [];
    let original = 0;
    let saved = 0;
    for (let i = 0; i < list.length; i++) {
      setUploadState(`Uploading ${i + 1} / ${list.length}…`);
      let file: File;
      try {
        file = await fitForUpload(list[i]);
      } catch {
        file = list[i];
      }
      const form = new FormData();
      form.set("file", file);
      form.set("title", readable(list[i].name));
      const r = await api<{ item: MediaItem & { optimization?: { originalBytes: number; savedBytes: number } } }>("media", { form });
      if (r.ok) {
        last = r.data.item;
        original += list[i].size;
        saved += Math.max(0, list[i].size - r.data.item.size_bytes);
      } else errors.push(`${list[i].name}: ${r.message}`);
    }
    setUploadState(null);
    setError(errors.length ? errorText(errors.join(" ")) : null);
    setOptimizedNote(saved > 0 && original > 0 ? `Optimized for the web: ${fmtBytes(original)} → ${fmtBytes(original - saved)} (${Math.round((saved / original) * 100)}% smaller, metadata removed).` : null);
    await load(0);
    if (last) {
      setSelected(last);
      onSelect?.(last);
      setTab("library");
    }
  }

  function patchLocal(item: MediaItem) {
    setItems((cur) => cur.map((i) => (i.id === item.id ? { ...i, ...item } : i)));
    setSelected((s) => (s && s.id === item.id ? { ...s, ...item } : s));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div className="mf-router" role="tablist">
        {canUpload && (
          <button type="button" role="tab" aria-selected={tab === "upload"} className={tab === "upload" ? "sa-active" : undefined} onClick={() => setTab("upload")}>
            Upload files
          </button>
        )}
        <button type="button" role="tab" aria-selected={tab === "library"} className={tab === "library" ? "sa-active" : undefined} onClick={() => setTab("library")}>
          Media Library
        </button>
      </div>
      <div className="mf-body">
        {tab === "upload" ? (
          <div className="mf-content">
            <div
              className={`mf-drop${dragging ? " mf-dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void upload(e.dataTransfer.files);
              }}
            >
              <p>Drop files to upload</p>
              <p className="sa-muted">or</p>
              <button type="button" className="button" onClick={() => fileRef.current?.click()} disabled={!!uploadState}>
                Select Files
              </button>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="sa-hide"
                onChange={(e) => {
                  if (e.target.files) void upload(e.target.files);
                  e.target.value = "";
                }}
              />
              <p className="sa-muted">Maximum upload file size: 15 MB.</p>
              {uploadState && <p aria-live="polite">{uploadState}</p>}
              {error && <p className="sa-red-text">{error}</p>}
            </div>
          </div>
        ) : (
          <>
            <div className="mf-content">
              <div className="mf-toolbar">
                <label className="sa-sr" htmlFor="mf-type">
                  Filter by type
                </label>
                <select id="mf-type" defaultValue="image">
                  <option value="image">Images</option>
                </select>
                <label className="sa-sr" htmlFor="mf-date">
                  Filter by date
                </label>
                <select id="mf-date" value={month} onChange={(e) => setMonth(e.target.value)}>
                  <option value="">All dates</option>
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </select>
                <span className="mf-search">
                  <label className="sa-sr" htmlFor="mf-search">
                    Search media
                  </label>
                  <input id="mf-search" type="search" placeholder="Search media" value={q} onChange={(e) => setQ(e.target.value)} />
                </span>
              </div>
              {error && <p className="sa-red-text">{error}</p>}
              {optimizedNote && (
                <p className="sa-muted" role="status">
                  {optimizedNote}
                </p>
              )}
              {!loading && items.length === 0 ? (
                <p className="sa-muted">No media items found.</p>
              ) : (
                <div className="mf-grid" role="listbox" aria-label="Media items">
                  {items.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      role="option"
                      aria-selected={selected?.id === i.id}
                      className={`mf-tile${selected?.id === i.id ? " mf-selected" : ""}`}
                      onClick={() => choose(i)}
                      onDoubleClick={() => onConfirm?.(i)}
                      title={i.title || i.filename}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnails from the media bucket */}
                      <img src={i.url} alt="" loading="lazy" />
                      <span className="mf-name">{i.title || i.filename}</span>
                      {selected?.id === i.id && (
                        <span className="mf-check" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {loading && <p className="sa-muted">Loading…</p>}
              {!loading && items.length < total && (
                <p style={{ textAlign: "center" }}>
                  <button type="button" className="button" onClick={() => load(items.length)}>
                    Load more
                  </button>
                </p>
              )}
            </div>
            <AttachmentDetails
              item={selected}
              canEdit={canEdit}
              canDelete={canDelete}
              onSaved={patchLocal}
              onDeleted={(id) => {
                setItems((cur) => cur.filter((i) => i.id !== id));
                setSelected(null);
                onSelect?.(null);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

function AttachmentDetails({
  item,
  canEdit,
  canDelete,
  onSaved,
  onDeleted,
}: {
  item: MediaItem | null;
  canEdit: boolean;
  canDelete: boolean;
  onSaved: (i: MediaItem) => void;
  onDeleted: (id: string) => void;
}) {
  const [state, setState] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ alt: "", title: "", caption: "", description: "" });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form when the selection changes
    setDraft({ alt: item?.alt ?? "", title: item?.title ?? "", caption: item?.caption ?? "", description: item?.description ?? "" });
    setState(null);
    setCopied(false);
  }, [item?.id, item?.alt, item?.title, item?.caption, item?.description]);

  if (!item) {
    return (
      <aside className="mf-details">
        <h3>Attachment details</h3>
        <p className="sa-muted">Select an image to see its details.</p>
      </aside>
    );
  }

  async function save(field: keyof typeof draft) {
    if (!item || !canEdit || draft[field] === (item[field] ?? "")) return;
    setState("Saving…");
    const r = await api<{ item: MediaItem }>(`media/${item.id}`, { method: "PATCH", body: { [field]: draft[field] } });
    if (!r.ok) return setState(errorText(r.message));
    setState("Saved.");
    onSaved(r.data.item);
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    const r = await api(`media/${item.id}`, { method: "DELETE" });
    setBusy(false);
    setConfirm(false);
    if (!r.ok) return setState(errorText(r.message));
    onDeleted(item.id);
  }

  const field = (key: keyof typeof draft, label: string, multiline: boolean, help?: string) => (
    <>
      <label htmlFor={`mf-${key}`}>{label}</label>
      <div>
        {multiline ? (
          <textarea id={`mf-${key}`} rows={key === "alt" ? 3 : 2} value={draft[key]} readOnly={!canEdit} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} onBlur={() => save(key)} />
        ) : (
          <input id={`mf-${key}`} type="text" value={draft[key]} readOnly={!canEdit} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} onBlur={() => save(key)} />
        )}
        {help && <p className="description">{help}</p>}
      </div>
    </>
  );

  return (
    <aside className="mf-details">
      <h3>Attachment details</h3>
      <div className="sa-row" style={{ alignItems: "flex-start", flexWrap: "nowrap", marginBottom: 12 }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
        <img src={item.url} alt="" style={{ width: 120, height: "auto", flex: "0 0 120px" }} />
        <div style={{ fontSize: 12, minWidth: 0, overflowWrap: "anywhere" }}>
          <strong>{item.filename}</strong>
          <div>{fmtDate(item.created_at, false)}</div>
          <div>{fmtBytes(item.size_bytes)}</div>
          {item.width && item.height && (
            <div>
              {item.width} by {item.height} pixels
            </div>
          )}
          <div>
            <a href={item.url} target="_blank" rel="noopener">
              View image
            </a>
          </div>
          {canDelete && (
            <button type="button" className="button-link sa-danger" onClick={() => setConfirm(true)}>
              Delete permanently
            </button>
          )}
        </div>
      </div>
      <div className="sa-kv">
        {field("alt", "Alt Text", true, "Learn how to describe the purpose of the image. Leave empty if the image is purely decorative.")}
        {field("title", "Title", false)}
        {field("caption", "Caption", true)}
        {field("description", "Description", true)}
        <label htmlFor="mf-url">File URL</label>
        <div>
          <input id="mf-url" type="text" readOnly value={item.url} onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="button button-small"
            style={{ marginTop: 4 }}
            onClick={() => {
              void navigator.clipboard?.writeText(item.url).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied!" : "Copy URL to clipboard"}
          </button>
        </div>
      </div>
      {state && (
        <p className={state.startsWith("Error") ? "sa-red-text" : "sa-muted"} aria-live="polite">
          {state}
        </p>
      )}
      <p className="sa-muted">
        Used in {item.usedIn?.length ?? 0} post(s).
        {item.usedIn?.length ? " " + item.usedIn.map((u) => u.title).join(", ") : ""}
      </p>
      {confirm && (
        <ConfirmModal title="Delete permanently" danger confirmLabel="Delete" busy={busy} onCancel={() => setConfirm(false)} onConfirm={remove}>
          <p>You are about to permanently delete this image. This cannot be undone.</p>
        </ConfirmModal>
      )}
    </aside>
  );
}

/** The modal frame; the caller sets title and button label (spec §7.16). */
export function MediaFrame({
  title = "Media library",
  buttonLabel = "Select",
  permissions,
  selectedId,
  onPick,
  onClose,
}: {
  title?: string;
  buttonLabel?: string;
  permissions: string[];
  selectedId?: string | null;
  onPick: (item: MediaItem) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const onSelect = useCallback((i: MediaItem | null) => setSelected(i), []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".sa-modal-backdrop")) onClose();
    };
    window.addEventListener("keydown", h);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", h);
    };
  }, [onClose]);

  return (
    <>
      <div className="mf-backdrop" onClick={onClose} />
      <div className="mf-frame" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mf-title">
          <h1>{title}</h1>
          <button type="button" className="mf-close" aria-label="Close dialog" onClick={onClose}>
            ×
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <MediaBrowser permissions={permissions} selectedId={selectedId} onSelect={onSelect} onConfirm={onPick} />
        </div>
        <div className="mf-footer">
          <button type="button" className="button button-primary" disabled={!selected} onClick={() => selected && onPick(selected)}>
            {buttonLabel}
          </button>
        </div>
      </div>
    </>
  );
}

export { MediaFrame as MediaPicker };
