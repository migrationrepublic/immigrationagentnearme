"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { inAppPath } from "./content-links";

/**
 * CMS content is stored HTML, so its links are plain <a> tags and every click
 * reloaded the whole page. This opens internal ones in-app, like the menu. The
 * served HTML (what search engines read) is unchanged, and without JavaScript
 * the links work as before. While the next page loads, a thin bar shows at the
 * top, because the browser's own loading sign does not appear.
 */
export default function ContentLinkNavigation() {
  const router = useRouter();
  const [loading, startTransition] = useTransition();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // New tab / new window / save clicks, and clicks something else already handled.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("article a[href]") : null;
      if (!a || typeof a.href !== "string") return;
      const path = inAppPath({ href: a.href, target: a.target, download: a.hasAttribute("download") }, window.location.href);
      if (!path) return;
      e.preventDefault();
      startTransition(() => router.push(path));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [router]);

  return loading ? <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[9999] h-[3px] bg-[#E40229] animate-pulse" /> : null;
}
