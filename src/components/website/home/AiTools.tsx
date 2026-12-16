"use client";

import { useEffect, useRef, useState } from "react";
import { AI_PROMPT, AI_TOOLS } from "./data";

/**
 * "Learn about Migration Republic with AI" buttons. Like WordPress: each opens the
 * assistant with the prompt, copies the prompt too, and shows a short toast.
 */
export default function AiTools({ className }: { className: string }) {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = (app: string) => {
    const show = (msg: string) => {
      setToast(msg);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setToast(null), 3500);
    };
    navigator.clipboard?.writeText(AI_PROMPT).then(
      () => show(`Prompt copied! Opening ${app}...`),
      () => show("Opening AI Chat...")
    );
  };

  return (
    <>
      <div className={className}>
        {AI_TOOLS.map((t) => (
          <a key={t.id} className="mr-ai-card" href={t.href} target="_blank" rel="noopener noreferrer" title={`Ask ${t.app} about Migration Republic`} onClick={() => copy(t.app)}>
            <span className="mr-ai-icon" aria-hidden="true">
              {t.icon.stroke ? (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon.d} /></svg>
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d={t.icon.d} /></svg>
              )}
            </span>
            <span className="mr-ai-name">{t.name}</span>
          </a>
        ))}
      </div>
      <div className={`mr-ai-toast${toast ? " show" : ""}`} role="status" aria-live="polite">
        <svg width="18" height="18" fill="none" stroke="#E40229" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
        <span>{toast}</span>
      </div>
    </>
  );
}
