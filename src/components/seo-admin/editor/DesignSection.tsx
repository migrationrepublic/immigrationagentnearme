"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Design } from "@/modules/cms/core/blocks";
import { sanitizeHtml } from "@/modules/cms/core/sanitizer";
import { inlineIcons } from "@/modules/cms/core/template-optimize";
import "@/components/website/cms-templates/pv.css";
import "@/components/website/cms-templates/pv-extra.css";
import "@/components/website/cms-templates/story.css";
import "@/components/website/cms-templates/story-extra.css";

/**
 * A design section (or the hero) shown in the real design. Visual mode edits
 * the text in place; HTML mode edits the markup. The stored HTML is always
 * sanitized before it is put into the page, so pasted markup can never run
 * code in the admin panel.
 */
export function DesignSection({ html, design, hero, onChange }: { html: string; design: Design; hero?: boolean; onChange: (html: string) => void }) {
  const [mode, setMode] = useState<"visual" | "html">("visual");
  const ref = useRef<HTMLDivElement>(null);
  // Same output as the public page: sanitized, icon-font classes as inline SVG.
  const safe = useMemo(() => inlineIcons(sanitizeHtml(html, { design: true, allowH1: hero })), [html, hero]);

  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== safe) el.innerHTML = safe;
  }, [safe, mode]);

  const emit = () => {
    const el = ref.current;
    if (el && el.innerHTML !== html) onChange(el.innerHTML);
  };

  return (
    <div>
      <div className="sa-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
        <span className="sa-muted" style={{ fontSize: 12 }}>
          {hero ? "Hero: holds the page's H1. Click any text to edit it." : "Click any text to edit it. Use HTML for structure changes."}
        </span>
        <div className="sa-editor-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "visual"} className={mode === "visual" ? "sa-active" : undefined} onClick={() => setMode("visual")}>
            Visual
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "html"}
            className={mode === "html" ? "sa-active" : undefined}
            onClick={() => {
              emit();
              setMode("html");
            }}
          >
            HTML
          </button>
        </div>
      </div>
      {mode === "visual" ? (
        <div className={`tpl-${design} sa-design-preview`}>
          <div className={design === "pv" ? "pv-wrap" : "wrap"}>
            <div
              ref={ref}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label={hero ? "Hero" : "Design section"}
              onInput={emit}
              onBlur={emit}
              onPaste={(e) => {
                // Keep the design's markup clean: paste text only inside a section.
                e.preventDefault();
                document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
              }}
            />
          </div>
        </div>
      ) : (
        <textarea className="sa-code-area" style={{ minHeight: 220 }} aria-label="Section HTML" spellCheck={false} value={html} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
