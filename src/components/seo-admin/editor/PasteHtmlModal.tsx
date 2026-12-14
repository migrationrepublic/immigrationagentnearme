"use client";

import { useState } from "react";
import type { Design } from "@/modules/cms/core/blocks";
import { importDesignHtml, type DesignImport } from "../design-import";
import { Modal } from "../ui";

/** "Paste HTML": paste a page written in the design's HTML; it becomes blocks. */
export function PasteHtmlModal({
  design,
  typeName,
  hasContent,
  onApply,
  onClose,
}: {
  design: Design;
  typeName: string;
  hasContent: boolean;
  onApply: (result: DesignImport) => void;
  onClose: () => void;
}) {
  const [html, setHtml] = useState("");
  const [result, setResult] = useState<DesignImport | null>(null);

  return (
    <Modal
      title="Paste HTML"
      wide
      onClose={onClose}
      actions={
        <>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          {!result ? (
            <button type="button" className="button button-primary" disabled={!html.trim()} onClick={() => setResult(importDesignHtml(html, design))}>
              Convert
            </button>
          ) : (
            <button type="button" className="button button-primary" disabled={!result.blocks.length} onClick={() => onApply(result)}>
              {hasContent ? "Replace content with this" : "Use this content"}
            </button>
          )}
        </>
      }
    >
      {!result ? (
        <>
          <p>
            Paste the full page HTML in the {typeName} design (the same HTML you used in Elementor). Sections, the hero and the FAQ become editable blocks. The CSS, schema scripts and
            contact bar are built into the template, so you can paste them too; they are removed automatically.
          </p>
          <label className="sa-sr" htmlFor="paste-html">
            Page HTML
          </label>
          <textarea id="paste-html" className="sa-code-area" style={{ minHeight: 320 }} spellCheck={false} autoFocus placeholder="<div class=&quot;pv-wrap&quot;> …" value={html} onChange={(e) => setHtml(e.target.value)} />
        </>
      ) : (
        <>
          <p>
            <strong>Found:</strong> {result.summary || "nothing usable"}.
          </p>
          {result.h1 && (
            <p>
              <strong>H1:</strong> {result.h1}
            </p>
          )}
          {result.pageTitle && (
            <p>
              <strong>Page title:</strong> {result.pageTitle}
            </p>
          )}
          {result.metaDescription && (
            <p>
              <strong>Meta description:</strong> {result.metaDescription}
            </p>
          )}
          {result.notes.length > 0 && (
            <ul style={{ listStyle: "disc", paddingLeft: "1.4em" }}>
              {result.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="description">
            The post title, SEO title and meta description are filled in only where they are still empty. {hasContent ? "The current content will be replaced." : ""}
          </p>
          <button type="button" className="button-link" onClick={() => setResult(null)}>
            ← Back to the HTML
          </button>
        </>
      )}
    </Modal>
  );
}
