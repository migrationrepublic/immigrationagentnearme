"use client";

import { useState } from "react";
import { MAX_FOCUS_KEYWORDS } from "@/modules/cms/core/keywords";
import type { ComputedView } from "@/modules/cms/core/post-view";
import { scoreTooltip } from "@/modules/cms/core/seo-score";
import type { GeneralSettings } from "@/modules/cms/core/settings";
import { ARTICLE_TYPES, scoreBand, type CheckResult, type EditorPayload } from "@/modules/cms/core/types";
import { canonicalError } from "@/modules/cms/core/payload";
import { api, errorText } from "../api-client";
import { SerpPreview } from "./SerpPreview";
import { SnippetEditor } from "./SnippetEditor";
import type { FeaturedLite, SetPayload } from "./types";

/** Rank Math SEO metabox (spec §7.4.3). */

type Tab = "general" | "advanced" | "schema" | "social";
const GROUPS: { key: "basic" | "additional" | "titleReadability" | "contentReadability"; label: string }[] = [
  { key: "basic", label: "Basic SEO" },
  { key: "additional", label: "Additional" },
  { key: "titleReadability", label: "Title Readability" },
  { key: "contentReadability", label: "Content Readability" },
];

export function RankMathBox({
  payload,
  set,
  view,
  postId,
  keywordUsedBefore,
  permissions,
  featured,
  settings,
  legacyPath,
}: {
  payload: EditorPayload;
  set: SetPayload;
  view: ComputedView;
  postId: string | null;
  keywordUsedBefore: number;
  permissions: string[];
  featured: FeaturedLite | null;
  settings: GeneralSettings;
  legacyPath: string | null;
}) {
  const [tab, setTab] = useState<Tab>("general");
  const [snippetOpen, setSnippetOpen] = useState(false);
  const canAdvanced = permissions.includes("seo.edit_advanced");
  const canCustomSchema = permissions.includes("schema.edit_custom");
  const canSchema = permissions.includes("schema.edit");

  return (
    <div className="postbox" id="rank-math-box">
      <div className="postbox-header">
        <h2 className="hndle">Rank Math SEO</h2>
      </div>
      <div className="rm-tabs" role="tablist">
        {(
          [
            ["general", "⚙ General"],
            ["advanced", "✦ Advanced"],
            ["schema", "{ } Schema"],
            ["social", "⤴ Social"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "sa-active" : undefined} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="rm-body">
        {tab === "general" && (
          <GeneralTab
            payload={payload}
            set={set}
            view={view}
            keywordUsedBefore={keywordUsedBefore}
            onEditSnippet={() => setSnippetOpen(true)}
          />
        )}
        {tab === "advanced" && (
          <fieldset disabled={!canAdvanced} style={{ border: 0, padding: 0, margin: 0 }}>
            {!canAdvanced && <p className="description">Robots and canonical settings need the &quot;seo.edit_advanced&quot; permission.</p>}
            <p>
              <strong>Robots Meta</strong>
            </p>
            <div className="sa-row" style={{ gap: 16 }}>
              <label>
                <input type="checkbox" checked={payload.robotsIndex} onChange={(e) => set({ robotsIndex: e.target.checked, ...(e.target.checked ? {} : { sitemapInclude: false }) })} /> Index
              </label>
              <label>
                <input type="checkbox" checked={payload.robotsFollow} onChange={(e) => set({ robotsFollow: e.target.checked })} /> Follow
              </label>
              <label>
                <input type="checkbox" checked={payload.sitemapInclude && payload.robotsIndex} disabled={!payload.robotsIndex} onChange={(e) => set({ sitemapInclude: e.target.checked })} /> Include in XML sitemap
              </label>
            </div>
            <label className="sa-label" htmlFor="rm-canonical">
              Canonical URL
            </label>
            <input id="rm-canonical" type="url" className="large-text" placeholder={view.url} value={payload.canonicalUrl} onChange={(e) => set({ canonicalUrl: e.target.value })} />
            <p className="description">The canonical URL informs search engines which version of this page is the preferred one. Leave it empty to use the post URL.</p>
            {canonicalError(payload.canonicalUrl) && <p className="sa-red-text">{canonicalError(payload.canonicalUrl)}</p>}
          </fieldset>
        )}
        {tab === "advanced" && (
          <>
            <label className="sa-label" htmlFor="rm-breadcrumb">
              Breadcrumb Title
            </label>
            <input id="rm-breadcrumb" type="text" className="large-text" value={payload.breadcrumbTitle} onChange={(e) => set({ breadcrumbTitle: e.target.value })} />
            <label className="sa-label" htmlFor="rm-h1">
              Custom H1
            </label>
            <input id="rm-h1" type="text" className="large-text" placeholder="Leave empty to use the post title" value={payload.customH1} onChange={(e) => set({ customH1: e.target.value })} />
            <label className="sa-label">
              <input type="checkbox" checked={payload.showUpdatedDate} onChange={(e) => set({ showUpdatedDate: e.target.checked })} /> Show the &quot;Updated&quot; date on the page
            </label>
          </>
        )}
        {tab === "schema" && <SchemaTab payload={payload} set={set} postId={postId} canSchema={canSchema} canCustom={canCustomSchema} />}
        {tab === "social" && <SocialTab payload={payload} set={set} view={view} featured={featured} settings={settings} />}
      </div>
      {snippetOpen && (
        <SnippetEditor
          payload={payload}
          set={set}
          settings={settings}
          seoTitle={view.seoTitle}
          metaDescription={view.metaDescription}
          url={view.url}
          legacyPath={legacyPath}
          onClose={() => setSnippetOpen(false)}
        />
      )}
    </div>
  );
}

function GeneralTab({
  payload,
  set,
  view,
  keywordUsedBefore,
  onEditSnippet,
}: {
  payload: EditorPayload;
  set: SetPayload;
  view: ComputedView;
  keywordUsedBefore: number;
  onEditSnippet: () => void;
}) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({ basic: true });
  const keywords = [payload.focusKeyword, ...payload.additionalKeywords].filter(Boolean);
  const full = keywords.length >= MAX_FOCUS_KEYWORDS;
  const sheet = view.sheet;
  const band = scoreBand(sheet.total);

  const setKeywords = (list: string[]) => set({ focusKeyword: list[0] ?? "", additionalKeywords: list.slice(1, MAX_FOCUS_KEYWORDS) });
  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const next = [...keywords];
    for (const p of parts) if (next.length < MAX_FOCUS_KEYWORDS && !next.some((k) => k.toLowerCase() === p.toLowerCase())) next.push(p);
    setKeywords(next);
    setInput("");
  };

  return (
    <>
      <p>
        <strong>Preview</strong>
      </p>
      <SerpPreview title={view.seoTitle} description={view.metaDescription} url={view.url} keyword={payload.focusKeyword} />
      <button type="button" className="button rm-edit-snippet" onClick={onEditSnippet}>
        ✎ Edit Snippet
      </button>

      <label className="sa-label" htmlFor="rm-kw-input">
        Focus Keyword <span title={`Add up to ${MAX_FOCUS_KEYWORDS} keywords. The first one is the primary keyword used for the checks.`} className="sa-muted">(?)</span>
      </label>
      <div className="sa-row" style={{ flexWrap: "nowrap", alignItems: "stretch" }}>
        <div className="rm-kw" style={{ flex: 1 }}>
          {keywords.map((k, i) => (
            <span key={k} className={`rm-chip${i === 0 ? " rm-primary" : ""}`}>
              {i === 0 && <span aria-label="Primary keyword">★</span>}
              {k}
              <button type="button" aria-label={`Remove keyword ${k}`} onClick={() => setKeywords(keywords.filter((x) => x !== k))}>
                ✕
              </button>
            </span>
          ))}
          <input
            id="rm-kw-input"
            type="text"
            value={input}
            disabled={full}
            placeholder={full ? `Maximum ${MAX_FOCUS_KEYWORDS} keywords` : keywords.length ? "Add another keyword" : "Example: partner visa australia"}
            onChange={(e) => {
              const v = e.target.value;
              if (v.includes(",")) add(v);
              else setInput(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(input);
              } else if (e.key === "Backspace" && !input && keywords.length) {
                setKeywords(keywords.slice(0, -1));
              }
            }}
            onBlur={() => add(input)}
          />
        </div>
        <span className={`sa-score-text ${band}`} title={scoreTooltip(sheet)} style={{ display: "inline-flex", alignItems: "center", marginLeft: 6 }}>
          {sheet.total} / 100
        </span>
      </div>
      {payload.focusKeyword && keywordUsedBefore > 0 && (
        <p className="sa-warnlist">
          ⚠ You have already used &quot;{payload.focusKeyword}&quot; as the focus keyword in {keywordUsedBefore} other post{keywordUsedBefore === 1 ? "" : "s"}.
        </p>
      )}
      <label className="sa-label" style={{ fontWeight: 400 }}>
        <input type="checkbox" checked={payload.isCornerstone} onChange={(e) => set({ isCornerstone: e.target.checked })} /> This post is Pillar Content{" "}
        <span className="sa-muted" title="Pillar content is your most important, in-depth content. It is suggested more often for internal links.">
          (?)
        </span>
      </label>

      {GROUPS.map((g) => {
        const checks: CheckResult[] = sheet.checklist.groups[g.key] ?? [];
        const errors = checks.filter((c) => c.status !== "pass").length;
        const isOpen = !!open[g.key];
        return (
          <div key={g.key} className="rm-group">
            <button type="button" className="rm-group-head" aria-expanded={isOpen} onClick={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}>
              <span>{g.label}</span>
              <span className="sa-row">
                <span className={`rm-group-pill ${errors ? "bad" : "okp"}`}>{errors ? `✕ ${errors} Errors` : "✓ All Good"}</span>
                <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
              </span>
            </button>
            {isOpen &&
              checks.map((c) => (
                <div key={c.id} className="rm-check">
                  <span className={`rm-icon ${c.status}`} aria-label={c.status === "pass" ? "Passed" : c.status === "warn" ? "Warning" : "Failed"}>
                    {c.status === "pass" ? "✓" : c.status === "warn" ? "!" : "✕"}
                  </span>
                  <span style={{ flex: 1 }}>{c.message}</span>
                  {c.tip && (
                    <span className="sa-muted" title={c.tip} style={{ cursor: "help" }}>
                      ?
                    </span>
                  )}
                </div>
              ))}
          </div>
        );
      })}
    </>
  );
}

function SchemaTab({ payload, set, postId, canSchema, canCustom }: { payload: EditorPayload; set: SetPayload; postId: string | null; canSchema: boolean; canCustom: boolean }) {
  const [check, setCheck] = useState<{ errors: string[]; warnings: string[]; html: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [headOpen, setHeadOpen] = useState(false);

  async function runCheck() {
    if (!postId) return;
    setBusy(true);
    const r = await api<{ html: string; validation: { errors: string[]; warnings: string[] } }>(`posts/${postId}/seo-head`);
    setBusy(false);
    if (!r.ok) return setErr(errorText(r.message));
    setErr(null);
    setCheck({ ...r.data.validation, html: r.data.html });
  }

  const words = payload.answerSummary.trim() ? payload.answerSummary.trim().split(/\s+/).length : 0;
  const refs = payload.references;
  const setRef = (i: number, patch: Partial<(typeof refs)[number]>) => set({ references: refs.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <>
      <div className="sa-row" style={{ justifyContent: "space-between" }}>
        <strong>Structured-data check (saved version)</strong>
        <button type="button" className="button button-small" onClick={runCheck} disabled={!postId || busy}>
          {busy ? "Checking…" : check ? "Re-check" : "Check"}
        </button>
      </div>
      {!postId && <p className="description">Save the post first to check its structured data.</p>}
      {err && <p className="sa-red-text">{err}</p>}
      {check && (
        <div style={{ margin: "8px 0" }}>
          {check.errors.length === 0 && check.warnings.length === 0 ? (
            <p style={{ color: "#00a32a" }}>✓ No problems found in the saved version.</p>
          ) : (
            <ul>
              {check.errors.map((e, i) => (
                <li key={`e${i}`} className="sa-red-text">
                  ✕ {e}
                </li>
              ))}
              {check.warnings.map((w, i) => (
                <li key={`w${i}`} className="sa-warnlist">
                  ⚠ {w}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="button-link" aria-expanded={headOpen} onClick={() => setHeadOpen((o) => !o)}>
            {headOpen ? "▾" : "▸"} Preview SEO head
          </button>
          {headOpen && <pre>{check.html}</pre>}
        </div>
      )}

      <fieldset disabled={!canSchema} style={{ border: 0, padding: 0, margin: 0 }}>
        <label className="sa-label" htmlFor="rm-article-type">
          Article Schema Type
        </label>
        <select id="rm-article-type" value={payload.articleType} onChange={(e) => set({ articleType: e.target.value as EditorPayload["articleType"] })}>
          {ARTICLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
              {t === "BlogPosting" ? " (Recommended)" : ""}
            </option>
          ))}
        </select>
        <div className="sa-stack" style={{ marginTop: 8 }}>
          <label>
            <input type="checkbox" checked={payload.faqEnabled} onChange={(e) => set({ faqEnabled: e.target.checked })} /> Include FAQPage Schema (from FAQ blocks)
          </label>
          <label>
            <input type="checkbox" checked={payload.howtoEnabled} onChange={(e) => set({ howtoEnabled: e.target.checked })} /> Include HowTo Schema (from Steps blocks)
          </label>
        </div>
      </fieldset>

      <label className="sa-label" htmlFor="rm-custom-jsonld">
        Custom Schema JSON-LD (Advanced)
      </label>
      {canCustom ? (
        <textarea id="rm-custom-jsonld" className="sa-code-area" style={{ minHeight: 140 }} placeholder='{"@context":"https://schema.org","@type":"…"}' value={payload.customJsonLd} onChange={(e) => set({ customJsonLd: e.target.value })} />
      ) : (
        <p className="description">Only an Admin or SEO Manager can edit custom JSON-LD.{payload.customJsonLd ? " This post has custom JSON-LD, which is kept as-is." : ""}</p>
      )}

      <h3 style={{ marginTop: 16 }}>Answer engines (AEO)</h3>
      <label className="sa-label" htmlFor="rm-pq">
        Primary question
      </label>
      <input id="rm-pq" type="text" className="large-text" placeholder="What is the 482 visa?" value={payload.primaryQuestion} onChange={(e) => set({ primaryQuestion: e.target.value })} />
      <label className="sa-label" htmlFor="rm-answer">
        Answer summary <span className={words && (words < 20 || words > 60) ? "sa-red-text" : "sa-muted"}>({words} words; aim for 20–60)</span>
      </label>
      <textarea id="rm-answer" className="large-text" rows={3} value={payload.answerSummary} onChange={(e) => set({ answerSummary: e.target.value })} />
      <div className="sa-grid2" style={{ gap: 10 }}>
        <div>
          <label className="sa-label" htmlFor="rm-entity">
            Primary entity name
          </label>
          <input id="rm-entity" type="text" className="large-text" value={payload.primaryEntity.name} onChange={(e) => set({ primaryEntity: { ...payload.primaryEntity, name: e.target.value } })} />
        </div>
        <div>
          <label className="sa-label" htmlFor="rm-entity-sameas">
            Entity sameAs URL
          </label>
          <input id="rm-entity-sameas" type="url" className="large-text" placeholder="https://www.wikidata.org/wiki/…" value={payload.primaryEntity.sameAs} onChange={(e) => set({ primaryEntity: { ...payload.primaryEntity, sameAs: e.target.value } })} />
        </div>
      </div>

      <h3 style={{ marginTop: 16 }}>References</h3>
      {refs.length === 0 && <p className="description">Cite official sources (for example the Department of Home Affairs) to support your answers.</p>}
      {refs.map((r, i) => (
        <div key={i} className="sa-row" style={{ alignItems: "flex-start", marginBottom: 6 }}>
          <input type="text" aria-label={`Reference ${i + 1} title`} placeholder="Title" value={r.title} onChange={(e) => setRef(i, { title: e.target.value })} />
          <input type="url" aria-label={`Reference ${i + 1} URL`} placeholder="https://…" value={r.url} onChange={(e) => setRef(i, { url: e.target.value })} style={{ flex: 1, minWidth: 180 }} />
          <input type="text" aria-label={`Reference ${i + 1} publisher`} placeholder="Publisher" value={r.publisher ?? ""} onChange={(e) => setRef(i, { publisher: e.target.value })} />
          <input type="text" aria-label={`Reference ${i + 1} published date`} placeholder="YYYY-MM-DD" style={{ width: 120 }} value={r.publishedDate ?? ""} onChange={(e) => setRef(i, { publishedDate: e.target.value })} />
          <button type="button" className="button button-small" aria-label={`Remove reference ${i + 1}`} onClick={() => set({ references: refs.filter((_, j) => j !== i) })}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="button button-small" onClick={() => set({ references: [...refs, { title: "", url: "", publisher: "", publishedDate: "", note: null }] })}>
        + Add reference
      </button>
    </>
  );
}

function SocialTab({ payload, set, view, featured, settings }: { payload: EditorPayload; set: SetPayload; view: ComputedView; featured: FeaturedLite | null; settings: GeneralSettings }) {
  const custom = !payload.useSeoValues;
  const title = custom ? payload.ogTitle || view.seoTitle : view.seoTitle;
  const desc = custom ? payload.ogDescription || view.metaDescription : view.metaDescription;
  const host = (() => {
    try {
      return new URL(view.url || "https://example.com").host.toUpperCase();
    } catch {
      return "";
    }
  })();
  const image = featured?.url || settings.defaultSocialImage;
  return (
    <>
      <label>
        <input type="checkbox" checked={payload.useSeoValues} onChange={(e) => set({ useSeoValues: e.target.checked })} /> Use SEO Title and Meta Description for Social
      </label>
      {custom && (
        <>
          <h3 style={{ marginTop: 14 }}>Facebook / Open Graph Custom Overrides</h3>
          <label className="sa-label" htmlFor="og-title">
            Title
          </label>
          <input id="og-title" type="text" className="large-text" value={payload.ogTitle} onChange={(e) => set({ ogTitle: e.target.value })} />
          <label className="sa-label" htmlFor="og-desc">
            Description
          </label>
          <textarea id="og-desc" className="large-text" rows={2} value={payload.ogDescription} onChange={(e) => set({ ogDescription: e.target.value })} />
          <h3 style={{ marginTop: 14 }}>X / Twitter Custom Overrides</h3>
          <label className="sa-label" htmlFor="tw-title">
            Title
          </label>
          <input id="tw-title" type="text" className="large-text" value={payload.twitterTitle} onChange={(e) => set({ twitterTitle: e.target.value })} />
          <label className="sa-label" htmlFor="tw-desc">
            Description
          </label>
          <textarea id="tw-desc" className="large-text" rows={2} value={payload.twitterDescription} onChange={(e) => set({ twitterDescription: e.target.value })} />
          <label className="sa-label" htmlFor="tw-card">
            Card type
          </label>
          <select id="tw-card" value={payload.twitterCard} onChange={(e) => set({ twitterCard: e.target.value as EditorPayload["twitterCard"] })}>
            <option value="summary_large_image">Summary card with large image</option>
            <option value="summary">Summary card</option>
          </select>
        </>
      )}
      <div style={{ border: "1px solid #dcdcde", marginTop: 14, maxWidth: 520 }}>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- social card preview
          <img src={image} alt="" style={{ width: "100%", height: 140, objectFit: "cover", display: "block" }} />
        ) : (
          <div style={{ height: 140, background: "#f0f0f1", display: "flex", alignItems: "center", justifyContent: "center" }} className="sa-muted">
            Default social image
          </div>
        )}
        <div style={{ padding: "8px 12px", background: "#f6f7f7" }}>
          <div className="sa-muted" style={{ fontSize: 12 }}>
            {host}
          </div>
          <div style={{ fontWeight: 600 }}>{title}</div>
          <div className="sa-muted">{desc}</div>
        </div>
      </div>
    </>
  );
}
