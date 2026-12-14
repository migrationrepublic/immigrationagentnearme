/** Redirect path rules (spec §7.9, §12.3). Browser-safe. */

export const REDIRECT_CODES = [301, 302, 307, 308, 410, 451] as const;
export type RedirectCode = (typeof REDIRECT_CODES)[number];

/**
 * Normalises a path for matching and storage: leading "/", no query or hash,
 * no trailing slash (except "/"), lowercase-insensitive matching is NOT applied
 * (paths are case-sensitive on the web). "/old-slug/" and "/old-slug" match.
 */
export function normalizePath(input: string): string {
  let p = (input ?? "").trim();
  try {
    if (/^https?:\/\//i.test(p)) p = new URL(p).pathname;
  } catch {
    /* keep */
  }
  p = p.split("#")[0].split("?")[0];
  if (!p.startsWith("/")) p = `/${p}`;
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p;
}

export interface RedirectRuleLike {
  source_path: string;
  match_type: "exact" | "regex";
  target_url: string | null;
  http_code: number;
  active: boolean;
  priority?: number;
}

/** Internal target → normalised path; external → null. */
export function internalPathOf(target: string, siteHost: string): string | null {
  const t = target.trim();
  if (t.startsWith("/") && !t.startsWith("//")) return normalizePath(t);
  try {
    const u = new URL(t);
    if (u.host.toLowerCase().replace(/^www\./, "") === siteHost.toLowerCase().replace(/^www\./, "")) return normalizePath(u.pathname);
  } catch {
    /* not a URL */
  }
  return null;
}

export function matchRedirect<T extends RedirectRuleLike>(rules: readonly T[], path: string): T | null {
  const p = normalizePath(path);
  const active = rules.filter((r) => r.active);
  const exact = active.find((r) => r.match_type === "exact" && normalizePath(r.source_path) === p);
  if (exact) return exact;
  const regex = active
    .filter((r) => r.match_type === "regex")
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  for (const r of regex) {
    try {
      if (new RegExp(r.source_path).test(p)) return r;
    } catch {
      /* invalid stored regex — ignore */
    }
  }
  return null;
}

export type ChainCheck = { ok: true } | { ok: false; kind: "loop" | "chain"; message: string; finalUrl?: string };

/**
 * Follows the target through existing rules (up to 10 hops).
 * Refuses loops and chains so every rule is a single hop (spec §7.9).
 */
export function checkSingleHop(
  sourcePath: string,
  target: string,
  rules: readonly RedirectRuleLike[],
  siteHost: string
): ChainCheck {
  const source = normalizePath(sourcePath);
  const others = rules.filter((r) => normalizePath(r.source_path) !== source);
  const seen = new Set<string>([source]);
  const current = internalPathOf(target, siteHost);
  if (current === null) return { ok: true };
  if (seen.has(current)) return { ok: false, kind: "loop", message: "This redirect would create a loop." };
  const first = matchRedirect(others, current);
  if (!first || first.http_code === 410 || first.http_code === 451 || !first.target_url) return { ok: true };
  // The target redirects: find where it ends (also detects loops further down).
  let finalUrl = first.target_url;
  for (let hop = 0; hop < 10; hop++) {
    const next = internalPathOf(finalUrl, siteHost);
    if (next === null) break;
    if (seen.has(next)) return { ok: false, kind: "loop", message: "This redirect would create a loop." };
    seen.add(next);
    const r = matchRedirect(others, next);
    if (!r || !r.target_url || r.http_code === 410 || r.http_code === 451) break;
    finalUrl = r.target_url;
  }
  return {
    ok: false,
    kind: "chain",
    finalUrl,
    message: `The target already redirects to ${finalUrl}. Point this rule at the final URL to avoid a redirect chain.`,
  };
}
