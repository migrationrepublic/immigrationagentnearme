"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { classicBody, isClassicBody, renderBlocksToHtml, renderToc, TOC_PLACEHOLDER } from "@/modules/cms/core/blocks";
import { coercePayload, payloadKey } from "@/modules/cms/core/payload";
import { computeView, postPathFor } from "@/modules/cms/core/post-view";
import { slugify } from "@/modules/cms/core/slug";
import type { Block, EditorPayload, MediaItem } from "@/modules/cms/core/types";
import { api, errorText } from "../api-client";
import { IndexingPanel } from "../IndexingPanel";
import { cleanPastedHtml, htmlToBlocks } from "../paste-clean";
import { ConfirmModal, Notice, Postbox, StatusNotice, useBoxOrder } from "../ui";
import { BlockEditor } from "./BlockEditor";
import { ClassicEditor } from "./ClassicEditor";
import { PrepublishModal, RemovalModal, ScheduleModal, type PrepublishIssue } from "./PostWorkflow";
import { RankMathBox } from "./RankMathBox";
import { Revisions } from "./Revisions";
import { AuthorBox, CategoriesBox, FeaturedBox, FormatBox, LinksBox, PublishBox, TagsBox } from "./SidebarBoxes";
import { typingSlug } from "./SnippetEditor";
import { designFor } from "@/modules/cms/core/templates";
import { PasteHtmlModal } from "./PasteHtmlModal";
import { isAdminRole, type EditorInit, type FeaturedLite, type SetPayload, type TermLite } from "./types";

/** The post editor (spec §7.4). */

const FLASH_KEY = "sa-flash";
const BOX_IDS = ["publish", "format", "categories", "tags", "author", "links", "featured"];
const BOX_TITLES: Record<string, string> = { publish: "Publish", format: "Format", categories: "Categories", tags: "Tags", author: "Author", links: "Link Suggestions", featured: "Featured image" };

function flash(msg: string) {
  try {
    sessionStorage.setItem(FLASH_KEY, msg);
  } catch {
    /* storage blocked */
  }
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function PostEditor({ init }: { init: EditorInit }) {
  const permissions = init.user.permissions;
  const isAdmin = isAdminRole(init.user.roles);
  const canPublish = permissions.includes("post.publish");
  const typeInfo = init.postTypes.find((t) => t.id === init.post.postType) ?? { id: init.post.postType, singular: "Post", plural: "Posts" };

  const [post, setPost] = useState(init.post);
  const [payload, setPayloadState] = useState<EditorPayload>(init.payload);
  const [savedKey, setSavedKey] = useState(() => payloadKey(init.payload));
  const [featured, setFeatured] = useState<FeaturedLite | null>(init.featured);
  const [categories, setCategories] = useState<TermLite[]>(init.categories);
  const [tags, setTags] = useState<TermLite[]>(init.tags);
  // Template types (Visa Subclass, Occupation, …) use their fixed design and the block editor.
  const design = designFor(init.post.postType);
  const [mode, setMode] = useState<"classic" | "blocks">(
    design && !init.payload.bodyJson.blocks.length ? "blocks" : isClassicBody(init.payload.bodyJson.blocks) ? "classic" : "blocks"
  );
  const [pasteOpen, setPasteOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [lockedBy, setLockedBy] = useState<{ name: string; canTakeOver: boolean } | null>(init.lock ? { name: init.lock.name, canTakeOver: isAdmin } : null);
  const [autosave, setAutosave] = useState<{ snapshot: EditorPayload; saved_at: string } | null>(null);
  const [autosavedAt, setAutosavedAt] = useState<string | null>(null);
  const [keywordUsed, setKeywordUsed] = useState(0);
  const [slugEditing, setSlugEditing] = useState(false);
  const [slugTouched, setSlugTouched] = useState(init.mode === "edit");
  const [minorUpdate, setMinorUpdate] = useState(false);
  const [workflow, setWorkflow] = useState<"schedule" | "unpublish" | "trash" | null>(null);
  const [prepublish, setPrepublish] = useState<{ blocking: PrepublishIssue[]; warnings: PrepublishIssue[] } | null>(null);
  const [switchTo, setSwitchTo] = useState<"classic" | "blocks" | null>(null);
  const { order, move } = useBoxOrder("mf-editor-box-order", BOX_IDS);

  const dirty = payloadKey(payload) !== savedKey;
  const dirtyRef = useRef(dirty);
  const payloadRef = useRef(payload);
  useEffect(() => {
    dirtyRef.current = dirty;
    payloadRef.current = payload;
  });

  const set: SetPayload = useCallback((patch) => {
    setPayloadState((p) => ({ ...p, ...(typeof patch === "function" ? patch(p) : patch) }));
  }, []);

  // ── Live analysis (same functions as the server) ──
  const deferred = useDeferredValue(payload);
  const view = useMemo(
    () =>
      computeView(deferred, {
        settings: init.settings,
        siteUrl: init.siteUrl,
        legacyPath: post.legacyPath,
        keywordUsedBefore: keywordUsed,
        brokenLinkCount: init.brokenLinks,
        featuredImage: featured ? { url: featured.url, alt: deferred.featuredAltOverride ?? featured.alt ?? "" } : null,
      }),
    [deferred, init.settings, init.siteUrl, post.legacyPath, keywordUsed, init.brokenLinks, featured]
  );

  // ── Flash message from a previous screen ──
  useEffect(() => {
    try {
      const f = sessionStorage.getItem(FLASH_KEY);
      if (f) {
        sessionStorage.removeItem(FLASH_KEY);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time flash message
        setMessage(f);
      }
    } catch {
      /* storage blocked */
    }
  }, []);

  // ── Focus keyword reuse (debounced) ──
  useEffect(() => {
    const kw = payload.focusKeyword.trim();
    const t = setTimeout(async () => {
      if (!kw) return setKeywordUsed(0);
      const r = await api<{ count: number }>(`keyword-usage?keyword=${encodeURIComponent(kw)}${post.id ? `&exclude=${post.id}` : ""}`);
      if (r.ok) setKeywordUsed(r.data.count);
    }, 600);
    return () => clearTimeout(t);
  }, [payload.focusKeyword, post.id]);

  // ── Unsaved-changes guard ──
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  // ── Edit lock: on open, every 45 s, released on leave ──
  const postId = post.id;
  useEffect(() => {
    if (!postId || !init.canEdit) return;
    let stopped = false;
    const beat = async (takeover = false) => {
      const r = await api<{ locked: boolean; holder: { name: string } | null; canTakeOver: boolean }>(`posts/${postId}/lock`, { body: { takeover } });
      if (stopped || !r.ok) return;
      setLockedBy(r.data.locked && r.data.holder ? { name: r.data.holder.name, canTakeOver: r.data.canTakeOver } : null);
    };
    void beat();
    const t = setInterval(() => void beat(), 45_000);
    const release = () => void api(`posts/${postId}/lock`, { method: "DELETE", keepalive: true });
    window.addEventListener("pagehide", release);
    return () => {
      stopped = true;
      clearInterval(t);
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [postId, init.canEdit]);

  // ── Stored autosave that differs from the saved post ──
  useEffect(() => {
    if (!postId) return;
    void api<{ autosave: { snapshot: EditorPayload; saved_at: string } | null }>(`posts/${postId}/autosave`).then((r) => {
      const a = r.ok ? r.data.autosave : null;
      if (!a) return;
      const restored = coercePayload(a.snapshot, init.payload);
      if (payloadKey(restored) !== payloadKey(init.payload)) setAutosave({ snapshot: restored, saved_at: a.saved_at });
    });
  }, [postId, init.payload]);

  // ── Autosave every 30 s while dirty ──
  const locked = !!lockedBy;
  useEffect(() => {
    if (!postId || locked) return;
    const t = setInterval(async () => {
      if (!dirtyRef.current) return;
      const r = await api<{ saved_at: string }>(`posts/${postId}/autosave`, { body: payloadRef.current });
      if (r.ok) setAutosavedAt(r.data.saved_at);
    }, 30_000);
    return () => clearInterval(t);
  }, [postId, locked]);

  // ── Double-submit protection ──
  // A new post is created at most ONCE per editor (the create promise is shared),
  // only one action runs at a time, and the buttons stay disabled while the
  // editor navigates to the saved post. (Without this, a second click during a
  // slow publish created a duplicate "…-2" post.)
  const createRef = useRef<Promise<string | null> | null>(null);
  const actionRef = useRef(false);
  const leavingRef = useRef(false);

  const go = (url: string) => {
    leavingRef.current = true;
    dirtyRef.current = false;
    setBusy("leaving");
    window.location.assign(url);
  };

  function exclusive<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
    return async (...args: A) => {
      if (actionRef.current || leavingRef.current) return;
      actionRef.current = true;
      try {
        await fn(...args);
      } finally {
        actionRef.current = false;
      }
    };
  }

  // ── Save ──
  const save = useCallback(
    async (opts: { overwrite?: boolean; quiet?: boolean } = {}): Promise<string | null> => {
      const current = payloadRef.current;
      setBusy((b) => b ?? "save");
      if (!post.id) {
        if (!createRef.current) {
          createRef.current = (async () => {
            const r = await api<{ id: string; version: number }>("posts", { body: { ...current, postType: post.postType } });
            if (!r.ok) {
              createRef.current = null; // allow a retry after a failure
              setMessage(errorText(r.message));
              return null;
            }
            setSavedKey(payloadKey(current));
            return r.data.id;
          })();
        }
        const id = await createRef.current;
        setBusy((b) => (b === "leaving" ? b : null));
        return id;
      }
      const r = await api<{ post: { id: string; slug: string; status: string }; version: number; error?: string }>(`posts/${post.id}`, {
        method: "PATCH",
        body: { ...current, version: opts.overwrite ? undefined : post.version, minor_update: minorUpdate },
      });
      setBusy(null);
      if (!r.ok) {
        const code = (r.data as { error?: string }).error;
        if (r.status === 409 && code === "version_conflict") setConflict(true);
        else if (r.status === 423) setLockedBy((l) => l ?? { name: "Another editor", canTakeOver: isAdmin });
        setMessage(errorText(r.message));
        return null;
      }
      setConflict(false);
      const next = r.data.post.slug && r.data.post.slug !== current.slug ? { ...current, slug: r.data.post.slug } : current;
      if (next !== current) setPayloadState(next);
      setSavedKey(payloadKey(next));
      setPost((p) => ({ ...p, version: r.data.version, status: r.data.post.status || p.status }));
      setAutosave(null);
      if (!opts.quiet) setMessage("Post saved successfully.");
      return post.id;
    },
    [post.id, post.postType, post.version, minorUpdate, isAdmin]
  );

  const editorUrl = (id: string) => `/seo-admin/blog/${id}${post.postType !== "post" ? `?post_type=${post.postType}` : ""}`;

  const saveFirst = async (): Promise<string | null> => {
    if (!post.id) return save({ quiet: true });
    if (dirtyRef.current) return save({ quiet: true });
    return post.id;
  };

  // ── Publish ──
  async function doPublish(ack: boolean, id: string) {
    setBusy("publish");
    const r = await api<{ version: number; blocking?: PrepublishIssue[]; warnings?: PrepublishIssue[] }>(`posts/${id}/publish`, { body: { acknowledge_warnings: ack } });
    setBusy(null);
    if (!r.ok) {
      if ((r.status === 409 || r.status === 422) && (r.data.blocking || r.data.warnings)) {
        setPrepublish({ blocking: r.data.blocking ?? [], warnings: r.data.warnings ?? [] });
        return false;
      }
      setMessage(errorText(r.message));
      return false;
    }
    setPrepublish(null);
    setPost((p) => ({ ...p, status: "published", version: r.data.version ?? p.version, publishedAt: p.publishedAt ?? new Date().toISOString(), scheduledAt: null }));
    setMessage(r.message);
    return true;
  }

  async function onPublish() {
    const live = post.status === "published" || post.status === "scheduled";
    if (live) {
      await save();
      return;
    }
    if (!post.id) {
      const id = await save({ quiet: true });
      if (!id) return;
      setBusy("publish");
      const r = await api(`posts/${id}/publish`, { body: { acknowledge_warnings: true } });
      flash(r.ok ? r.message : errorText(r.message));
      go(editorUrl(id));
      return;
    }
    const id = await saveFirst();
    if (id) await doPublish(false, id);
  }

  async function onSaveDraft() {
    const id = await save();
    if (id && !post.id) {
      flash("Post saved successfully.");
      go(editorUrl(id));
    }
  }

  async function onPreview() {
    const win = window.open("about:blank", "_blank");
    const id = await saveFirst();
    if (!id) {
      win?.close();
      return;
    }
    if (win) win.location.href = `/preview/${id}`;
    if (!post.id) {
      flash("Post saved successfully.");
      go(editorUrl(id));
    }
  }

  async function onSubmitReview() {
    const id = await saveFirst();
    if (!id) return;
    setBusy("review");
    const r = await api<{ version?: number }>(`posts/${id}/submit-review`, { method: "POST" });
    setBusy(null);
    if (!post.id) {
      flash(r.ok ? r.message : errorText(r.message));
      go(editorUrl(id));
      return;
    }
    if (!r.ok) return setMessage(errorText(r.message));
    setPost((p) => ({ ...p, status: "pending_review", version: r.data.version ?? p.version }));
    setMessage(r.message);
  }

  async function onWorkflow(kind: "schedule" | "unpublish" | "trash" | "duplicate") {
    if (kind !== "duplicate") return setWorkflow(kind);
    if (!post.id) return;
    setBusy("duplicate");
    const r = await api<{ id: string }>(`posts/${post.id}/duplicate`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return setMessage(errorText(r.message));
    flash("Duplicate created. You are now editing the copy.");
    go(editorUrl(r.data.id));
  }

  async function schedule(iso: string) {
    const id = await saveFirst();
    if (!id) return;
    setBusy("schedule");
    const r = await api<{ version?: number }>(`posts/${id}/schedule`, { body: { publish_at: iso } });
    setBusy(null);
    setWorkflow(null);
    if (!r.ok) {
      if (r.data && ((r.data as { blocking?: unknown }).blocking || (r.data as { warnings?: unknown }).warnings)) {
        const d = r.data as { blocking?: PrepublishIssue[]; warnings?: PrepublishIssue[] };
        setMessage(errorText(r.message + " " + [...(d.blocking ?? []), ...(d.warnings ?? [])].map((i) => i.message).join(" ")));
        return;
      }
      return setMessage(errorText(r.message));
    }
    setPost((p) => ({ ...p, status: "scheduled", scheduledAt: iso, version: r.data.version ?? p.version }));
    setMessage(r.message);
  }

  async function removal(kind: "unpublish" | "trash", behavior: string, target: string) {
    if (!post.id) return;
    setBusy(kind);
    const r = await api<{ version?: number }>(`posts/${post.id}/${kind}`, { body: { behavior, redirect_target: target || undefined } });
    setBusy(null);
    setWorkflow(null);
    if (!r.ok) return setMessage(errorText(r.message));
    if (kind === "trash") {
      go(`/seo-admin/blog${post.postType !== "post" ? `?post_type=${post.postType}` : ""}`);
      return;
    }
    setPost((p) => ({ ...p, status: "unpublished", version: r.data.version ?? p.version + 1 }));
    setMessage(r.message);
  }

  async function takeOver() {
    if (!post.id) return;
    const r = await api<{ locked: boolean }>(`posts/${post.id}/lock`, { body: { takeover: true } });
    if (r.ok && !r.data.locked) {
      setLockedBy(null);
      setMessage("You took over editing. Saving is turned on again.");
    } else setMessage(errorText(r.message));
  }

  // ── Body mode switching ──
  function confirmSwitch() {
    if (switchTo === "blocks") {
      const html = String(payload.bodyJson.blocks[0]?.data?.html ?? "");
      const blocks = html.trim() ? htmlToBlocks(cleanPastedHtml(html).html) : [];
      set({ bodyJson: { blocks } });
      setMode("blocks");
    } else if (switchTo === "classic") {
      const r = renderBlocksToHtml(payload.bodyJson.blocks);
      const toc = renderToc(r.headings);
      const html = toc && payload.bodyJson.blocks.some((b) => b.type === "toc") ? r.html.split(toc).join(TOC_PLACEHOLDER) : r.html;
      set({ bodyJson: { blocks: html.trim() ? classicBody(html) : [] } });
      setMode("classic");
    }
    setSwitchTo(null);
  }

  const classicHtml = String(payload.bodyJson.blocks[0]?.data?.html ?? "");
  const statusBar = (
    <div className="sa-statusbar">
      <span>Word count: {view.render.wordCount}</span>
      <span>
        {autosavedAt && <>Autosaved at {clock(autosavedAt)} · </>}
        {dirty ? <strong>Unsaved changes</strong> : "All changes saved"}
      </span>
      <button type="button" className="button-link" onClick={() => setSwitchTo(mode === "classic" ? "blocks" : "classic")}>
        {mode === "classic" ? "Switch to block editor" : "Switch to classic editor"}
      </button>
    </div>
  );

  const path = postPathFor(payload.slug, post.legacyPath);
  const onTitle = (title: string) => set(() => ({ title, ...(!slugTouched && !post.legacyPath ? { slug: slugify(title, 100) } : {}) }));

  const boxes: Record<string, React.ReactNode> = {
    publish: (
      <PublishBox
        status={post.status}
        isNew={!post.id}
        dirty={dirty}
        busy={busy}
        canPublish={canPublish}
        canTrash={permissions.includes("post.delete") || (post.createdBy === init.user.id && (post.status === "draft" || post.status === "pending_review"))}
        revisionCount={init.revisionCount}
        publishedAt={post.publishedAt}
        scheduledAt={post.scheduledAt}
        minorUpdate={minorUpdate}
        sheet={view.sheet}
        locked={locked}
        onMinorUpdate={setMinorUpdate}
        onSaveDraft={exclusive(onSaveDraft)}
        onPreview={exclusive(onPreview)}
        onPublish={exclusive(onPublish)}
        onSubmitReview={exclusive(onSubmitReview)}
        onWorkflow={exclusive(onWorkflow)}
      />
    ),
    format: <FormatBox />,
    categories: <CategoriesBox payload={payload} set={set} categories={categories} canManage={permissions.includes("taxonomy.manage")} onCreated={(t) => setCategories((c) => [...c, t])} />,
    tags: <TagsBox payload={payload} set={set} tags={tags} onCreated={(t) => setTags((c) => [...c, t])} />,
    author: <AuthorBox payload={payload} set={set} authors={init.authors} />,
    links: <LinksBox postId={post.id} version={post.version} />,
    featured: (
      <FeaturedBox
        featured={featured}
        permissions={permissions}
        onPick={(m: MediaItem) => {
          setFeatured({ id: m.id, url: m.url, alt: m.alt ?? "", title: m.title ?? "", width: m.width, height: m.height });
          set({ featuredMediaId: m.id, featuredAltOverride: null });
        }}
        onRemove={() => {
          setFeatured(null);
          set({ featuredMediaId: null, featuredAltOverride: null });
        }}
      />
    ),
  };

  return (
    <>
      <h1 className="wp-heading-inline">{post.id ? `Edit ${typeInfo.singular}` : `Add ${typeInfo.singular}`}</h1>
      {post.id && (
        <a className="page-title-action" href={`/seo-admin/blog/new${post.postType !== "post" ? `?post_type=${post.postType}` : ""}`}>
          Add {typeInfo.singular}
        </a>
      )}
      {design && (
        <button type="button" className="page-title-action" onClick={() => setPasteOpen(true)}>
          📋 Paste HTML
        </button>
      )}
      <hr className="wp-header-end" />
      {design && (
        <p className="sa-subtitle">
          {typeInfo.plural} use the {design === "pv" ? "Visa Subclass / Occupation" : "Visa Solution / Success Story"} design automatically. Paste the page HTML or add design sections below.
        </p>
      )}

      {lockedBy && (
        <Notice type="error">
          <p>
            {lockedBy.name} is editing this post right now, so saving is turned off for you.{" "}
            {lockedBy.canTakeOver && (
              <button type="button" className="button button-small" onClick={takeOver}>
                Take over
              </button>
            )}
          </p>
        </Notice>
      )}
      {conflict && (
        <Notice type="error">
          <p>
            Someone else updated this post after you opened it.{" "}
            <button type="button" className="button button-small" onClick={exclusive(() => save({ overwrite: true }))}>
              Overwrite
            </button>{" "}
            <button
              type="button"
              className="button button-small"
              onClick={() => {
                dirtyRef.current = false;
                window.location.reload();
              }}
            >
              Reload
            </button>
          </p>
        </Notice>
      )}
      {autosave && (
        <Notice type="warning">
          <p>
            An unsaved autosaved version from {new Date(autosave.saved_at).toLocaleString()} was found.{" "}
            <button
              type="button"
              className="button button-small"
              onClick={() => {
                setPayloadState(autosave.snapshot);
                setMode(isClassicBody(autosave.snapshot.bodyJson.blocks) ? "classic" : "blocks");
                setAutosave(null);
              }}
            >
              Restore
            </button>{" "}
            <button type="button" className="button button-small" onClick={() => setAutosave(null)}>
              Dismiss
            </button>
          </p>
        </Notice>
      )}
      <StatusNotice message={message} onDismiss={() => setMessage(null)} />
      {info && (
        <Notice type="info" onDismiss={() => setInfo(null)}>
          <p>{info}</p>
        </Notice>
      )}

      <div className="sa-editor">
        <div style={{ minWidth: 0 }}>
          <label className="sa-sr" htmlFor="post-title">
            Title
          </label>
          <input id="post-title" type="text" className="sa-title-input" placeholder="Add title" value={payload.title} onChange={(e) => onTitle(e.target.value)} />
          {(payload.title || payload.slug || post.legacyPath) && (
            <div className="sa-permalink">
              <strong>Permalink:</strong>
              {post.legacyPath ? (
                <a href={init.siteUrl + post.legacyPath} target="_blank" rel="noopener">
                  {init.siteUrl}
                  {post.legacyPath}
                </a>
              ) : slugEditing ? (
                <>
                  <span>{init.siteUrl}/</span>
                  <input
                    type="text"
                    aria-label="Slug"
                    autoFocus
                    value={payload.slug}
                    onChange={(e) => set({ slug: typingSlug(e.target.value) })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setSlugEditing(false);
                      }
                    }}
                  />
                  <span>/</span>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => {
                      set((p) => ({ slug: p.slug.replace(/^-+|-+$/g, "") || slugify(p.title, 100) }));
                      setSlugTouched(true);
                      setSlugEditing(false);
                    }}
                  >
                    OK
                  </button>
                </>
              ) : (
                <>
                  <span>
                    {init.siteUrl}/<strong>{payload.slug}</strong>/
                  </span>
                  <button type="button" className="button button-small" onClick={() => setSlugEditing(true)}>
                    Edit
                  </button>
                </>
              )}
            </div>
          )}

          {mode === "classic" ? (
            <ClassicEditor
              html={classicHtml}
              onChange={(html) => set({ bodyJson: { blocks: html.trim() || payload.bodyJson.blocks.length ? classicBody(html) : [] } })}
              permissions={permissions}
              onNotice={setInfo}
              footer={statusBar}
            />
          ) : (
            <BlockEditor
              blocks={payload.bodyJson.blocks}
              onChange={(blocks: Block[]) => set({ bodyJson: { blocks } })}
              isAdmin={isAdmin}
              permissions={permissions}
              focusKeyword={payload.focusKeyword}
              onNotice={setInfo}
              footer={statusBar}
              design={design}
              onHeroH1={(h1) => set({ customH1: h1 })}
            />
          )}

          <Postbox title="Excerpt" defaultClosed={!payload.excerpt}>
            <label className="sa-sr" htmlFor="post-excerpt">
              Excerpt
            </label>
            <textarea id="post-excerpt" className="large-text" rows={3} value={payload.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />
            <p className="description">Excerpts are optional hand-crafted summaries shown on the blog index. They are never used as the meta description.</p>
          </Postbox>

          <RankMathBox
            payload={payload}
            set={set}
            view={view}
            postId={post.id}
            keywordUsedBefore={keywordUsed}
            permissions={permissions}
            featured={featured}
            settings={init.settings}
            legacyPath={post.legacyPath}
          />

          {post.id && post.status === "published" && (
            <Postbox title="Search Engine Indexing">
              <IndexingPanel postId={post.id} permissions={permissions} />
            </Postbox>
          )}

          {post.id && (
            <Revisions
              postId={post.id}
              version={post.version}
              onNotice={(m) => setMessage(m)}
              onLoad={(p) => {
                const next = coercePayload(p, payloadRef.current);
                setPayloadState(next);
                setMode(isClassicBody(next.bodyJson.blocks) ? "classic" : "blocks");
              }}
            />
          )}
          <p className="sa-muted" style={{ fontSize: 12 }}>
            Public URL: {path ? init.siteUrl + path : "—"}
          </p>
        </div>

        <div>
          {order.map((id, i) => (
            <Postbox key={id} id={`box-${id}`} title={BOX_TITLES[id]} flush={id === "publish"} onMoveUp={i > 0 ? () => move(id, -1) : undefined} onMoveDown={i < order.length - 1 ? () => move(id, 1) : undefined}>
              {boxes[id]}
            </Postbox>
          ))}
        </div>
      </div>

      {workflow === "schedule" && <ScheduleModal current={post.scheduledAt} busy={busy === "schedule"} onCancel={() => setWorkflow(null)} onSchedule={exclusive(schedule)} />}
      {(workflow === "unpublish" || workflow === "trash") && (
        <RemovalModal kind={workflow} busy={busy === workflow} onCancel={() => setWorkflow(null)} onConfirm={exclusive((b: "404" | "410" | "301", t: string) => removal(workflow, b, t))} />
      )}
      {prepublish && post.id && (
        <PrepublishModal blocking={prepublish.blocking} warnings={prepublish.warnings} busy={busy === "publish"} onBack={() => setPrepublish(null)} onAcknowledge={exclusive(() => doPublish(true, post.id as string))} />
      )}
      {pasteOpen && design && (
        <PasteHtmlModal
          design={design}
          typeName={typeInfo.singular}
          hasContent={payload.bodyJson.blocks.length > 0}
          onClose={() => setPasteOpen(false)}
          onApply={(r) => {
            set((p) => ({
              bodyJson: { blocks: r.blocks },
              title: p.title || r.h1 || r.pageTitle,
              customH1: r.h1 || p.customH1,
              seoTitleRaw: p.seoTitleRaw || r.pageTitle,
              metaDescriptionRaw: p.metaDescriptionRaw || r.metaDescription,
              ...(!slugTouched && !post.legacyPath && !p.slug ? { slug: slugify(p.title || r.h1 || r.pageTitle, 100) } : {}),
            }));
            setMode("blocks");
            setPasteOpen(false);
            setInfo(`Converted: ${r.summary}. Review the content, then save.`);
          }}
        />
      )}
      {switchTo && (
        <ConfirmModal title={switchTo === "blocks" ? "Switch to block editor" : "Switch to classic editor"} confirmLabel="Switch" onCancel={() => setSwitchTo(null)} onConfirm={confirmSwitch}>
          <p>
            {switchTo === "blocks"
              ? "The HTML will be cleaned and converted into blocks. Check the result before you save."
              : "The blocks will be turned into HTML. FAQ and Steps blocks become plain HTML, so their schema is no longer generated from blocks."}
          </p>
        </ConfirmModal>
      )}
    </>
  );
}
