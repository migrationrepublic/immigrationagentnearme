"use client";

import { useRef, type ReactNode } from "react";

const Arrow = ({ d }: { d: string }) => (
  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** Heading row with prev/next buttons over a horizontally scrolling track (one card per click). */
export default function Carousel({ head, label, children }: { head: ReactNode; label: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const step = (dir: 1 | -1) => {
    const t = track.current;
    if (!t) return;
    const card = t.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(t).columnGap) || 24;
    t.scrollBy({ left: dir * ((card?.getBoundingClientRect().width ?? 360) + gap), behavior: "smooth" });
  };
  return (
    <>
      <div className="mr-carousel-head">
        <div className="mr-carousel-title">{head}</div>
        <div className="mr-carousel-nav">
          <button type="button" className="mr-nav-btn" aria-label={`Previous ${label}`} onClick={() => step(-1)}>
            <Arrow d="M15 19l-7-7 7-7" />
          </button>
          <button type="button" className="mr-nav-btn" aria-label={`Next ${label}`} onClick={() => step(1)}>
            <Arrow d="M9 5l7 7-7 7" />
          </button>
        </div>
      </div>
      <div ref={track} className="mr-carousel-track">
        {children}
      </div>
    </>
  );
}
