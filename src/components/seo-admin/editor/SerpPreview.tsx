"use client";

import type { ReactNode } from "react";

/** Google-style result preview (spec §7.4.3). */

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function bold(text: string, keyword: string): ReactNode {
  const k = keyword.trim();
  if (!k) return text;
  const idx = text.toLowerCase().indexOf(k.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <strong>{text.slice(idx, idx + k.length)}</strong>
      {text.slice(idx + k.length)}
    </>
  );
}

export function SerpPreview({ title, description, url, keyword, mobile }: { title: string; description: string; url: string; keyword: string; mobile?: boolean }) {
  const shownUrl = cut(url.replace(/^https?:\/\//, "").replace(/\/$/, "").split("/").join(" › "), 74);
  const slugKw = keyword.trim().toLowerCase().replace(/\s+/g, "-");
  return (
    <div className={`rm-serp${mobile ? " rm-mobile" : ""}`}>
      <div className="rm-url">
        {bold(shownUrl, slugKw)} <span aria-hidden="true">⋮</span>
      </div>
      <div className="rm-title">{bold(cut(title || "(no title)", 60), keyword)}</div>
      <div className="rm-desc">
        {description ? (
          bold(cut(description, 160), keyword)
        ) : (
          <span className="sa-muted">Please provide a meta description by editing the snippet below. If you don&apos;t, Google will use the most relevant part of your post&apos;s content.</span>
        )}
      </div>
    </div>
  );
}
