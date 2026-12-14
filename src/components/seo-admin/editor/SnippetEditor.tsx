"use client";

import { useState } from "react";
import { calculatePixelWidth } from "@/modules/cms/core/analysis";
import type { GeneralSettings } from "@/modules/cms/core/settings";
import type { EditorPayload } from "@/modules/cms/core/types";
import { SidePanel } from "../ui";
import { SerpPreview } from "./SerpPreview";
import type { SetPayload } from "./types";

/** Preview Snippet Editor side panel (spec §7.4.4). */

/** Lowercase letters, digits and single hyphens while typing (the server finalises the slug). */
export const typingSlug = (v: string) => v.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").replace(/-{2,}/g, "-").slice(0, 150);

const COLORS = ["#e2401c", "#f58d1d", "#e8b100", "#9fbf2f", "#5aa832"];

export function Meter({ ratio, over }: { ratio: number; over: boolean }) {
  const filled = over ? 5 : Math.min(5, Math.ceil(Math.max(0, ratio) * 5));
  return (
    <div className="sn-meter" aria-hidden="true">
      {COLORS.map((c, i) => (
        <span key={c} style={{ background: over ? "#e2401c" : i < filled ? COLORS[filled - 1] : "#e5e5e5" }} />
      ))}
    </div>
  );
}

export function SnippetEditor({
  payload,
  set,
  settings,
  seoTitle,
  metaDescription,
  url,
  legacyPath,
  onClose,
}: {
  payload: EditorPayload;
  set: SetPayload;
  settings: GeneralSettings;
  seoTitle: string;
  metaDescription: string;
  url: string;
  legacyPath: string | null;
  onClose: () => void;
}) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const titleField = payload.seoTitleRaw || settings.titleTemplate;
  const titlePx = calculatePixelWidth(seoTitle);
  const descPx = calculatePixelWidth(metaDescription, 0.7);
  const titleOver = seoTitle.length > 60 || titlePx > 580;
  const descOver = metaDescription.length > 160 || descPx > 920;
  const urlOver = url.length > 75;

  return (
    <SidePanel title="Preview Snippet Editor" onClose={onClose}>
      <div className="sa-tabs">
        <button type="button" className="sa-active">
          General
        </button>
      </div>
      <div className="sa-row" style={{ justifyContent: "space-between" }}>
        <strong>Preview</strong>
        <div className="sa-row">
          <button type="button" className={`button button-small${device === "desktop" ? " button-primary" : ""}`} aria-pressed={device === "desktop"} aria-label="Desktop preview" onClick={() => setDevice("desktop")}>
            🖥
          </button>
          <button type="button" className={`button button-small${device === "mobile" ? " button-primary" : ""}`} aria-pressed={device === "mobile"} aria-label="Mobile preview" onClick={() => setDevice("mobile")}>
            📱
          </button>
        </div>
      </div>
      <SerpPreview title={seoTitle} description={metaDescription} url={url} keyword={payload.focusKeyword} mobile={device === "mobile"} />

      <div className="sn-card">
        <div className="sa-row">
          <label htmlFor="sn-title">
            <strong>Title</strong>
          </label>
          <span className={titleOver ? "sa-red-text" : "sa-muted"}>
            {seoTitle.length} / 60 ({titlePx}px / 580px)
          </span>
        </div>
        <Meter ratio={Math.max(seoTitle.length / 60, titlePx / 580)} over={titleOver} />
        <input
          id="sn-title"
          type="text"
          className="large-text"
          style={{ marginTop: 8 }}
          value={titleField}
          onChange={(e) => {
            const v = e.target.value;
            set({ seoTitleRaw: v.trim() === settings.titleTemplate.trim() ? "" : v });
          }}
        />
        <p className="description">This is what will appear in the first line when this post shows up in the search results.</p>
        <p className="description">Variables: %title% %sep% %sitename%. They are expanded into a fixed title when you save.</p>
      </div>

      <div className="sn-card">
        <div className="sa-row">
          <label htmlFor="sn-slug">
            <strong>Permalink</strong>
          </label>
          <span className={urlOver ? "sa-red-text" : "sa-muted"}>{url.length} / 75</span>
        </div>
        <Meter ratio={url.length / 75} over={urlOver} />
        {legacyPath ? (
          <input id="sn-slug" type="text" className="large-text" style={{ marginTop: 8 }} value={legacyPath} readOnly />
        ) : (
          <input id="sn-slug" type="text" className="large-text" style={{ marginTop: 8 }} value={payload.slug} onChange={(e) => set({ slug: typingSlug(e.target.value) })} />
        )}
        <p className="description">This is the unique URL of this page, displayed below the post title in the search results.</p>
      </div>

      <div className="sn-card">
        <div className="sa-row">
          <label htmlFor="sn-desc">
            <strong>Description</strong>
          </label>
          <span className={descOver ? "sa-red-text" : "sa-muted"}>
            {metaDescription.length} / 160 ({descPx}px / 920px)
          </span>
        </div>
        <Meter ratio={Math.max(metaDescription.length / 160, descPx / 920)} over={descOver} />
        <textarea id="sn-desc" className="large-text" rows={4} style={{ marginTop: 8 }} placeholder={payload.metaDescriptionRaw ? "" : metaDescription} value={payload.metaDescriptionRaw} onChange={(e) => set({ metaDescriptionRaw: e.target.value })} />
        <p className="description">This is what will appear as the description when this post shows up in the search results.</p>
      </div>
    </SidePanel>
  );
}
