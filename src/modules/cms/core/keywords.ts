/** Focus keywords, Rank Math logic (spec §8.0). Browser-safe. */

/** 1 primary + up to 4 secondary: what the site's Rank Math editor allows and shows (owner's decision 2026-12-06). */
export const MAX_FOCUS_KEYWORDS = 5;
export const DENSITY_RANGE = { min: 1, max: 2.5 } as const;

export type DensityStatus = "passed" | "needs_improvement" | "failed";

/** Lowercase, accents stripped (NFKD), apostrophes dropped, split on non letters/digits. */
export function keywordTokens(text: string): string[] {
  return (text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const keyOf = (kw: string) => keywordTokens(kw).join(" ");

/** Primary first, de-duplicated case- and hyphen-insensitively, capped at MAX_FOCUS_KEYWORDS. */
export function focusKeywordList(primary: string | null | undefined, additional: readonly unknown[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [primary, ...additional]) {
    if (typeof raw !== "string") continue;
    const kw = raw.trim().replace(/\s+/g, " ");
    const k = keyOf(kw);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(kw);
    if (out.length === MAX_FOCUS_KEYWORDS) break;
  }
  return out;
}

/** Exact token-sequence matches, without overlap. */
export function countKeywordOccurrences(text: string, keyword: string): number {
  const t = keywordTokens(text);
  const k = keywordTokens(keyword);
  if (!k.length || t.length < k.length) return 0;
  let n = 0;
  for (let i = 0; i <= t.length - k.length; ) {
    let ok = true;
    for (let j = 0; j < k.length; j++) {
      if (t[i + j] !== k[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      n++;
      i += k.length;
    } else i++;
  }
  return n;
}

export const containsPhrase = (text: string, phrase: string) => countKeywordOccurrences(text, phrase) > 0;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * "The Focus Keyword and combination": every keyword counts towards one total;
 * longest keywords first; each word is counted once.
 */
export function combinedKeywordDensity(
  plain: string,
  keywords: readonly string[],
  wordCount: number
): { occurrences: number; density: number } {
  const tokens = keywordTokens(plain);
  const used = new Array<boolean>(tokens.length).fill(false);
  const kws = keywords
    .map(keywordTokens)
    .filter((k) => k.length)
    .sort((a, b) => b.length - a.length);
  let occurrences = 0;
  for (const k of kws) {
    for (let i = 0; i <= tokens.length - k.length; ) {
      let ok = true;
      for (let j = 0; j < k.length; j++) {
        if (used[i + j] || tokens[i + j] !== k[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (let j = 0; j < k.length; j++) used[i + j] = true;
        occurrences++;
        i += k.length;
      } else i++;
    }
  }
  const density = wordCount > 0 ? round2((occurrences / wordCount) * 100) : 0;
  return { occurrences, density };
}

export function densityStatus(density: number): DensityStatus {
  if (density <= 0) return "failed";
  if (density < DENSITY_RANGE.min) return "needs_improvement";
  if (density <= DENSITY_RANGE.max) return "passed";
  return "failed";
}

export interface KeywordDensity {
  keyword: string;
  primary: boolean;
  occurrences: number;
  density: number;
  status: DensityStatus;
  message: string;
}

/** Per-keyword breakdown (kept for the API and tests; not shown in the UI). */
export function analyzeKeywordDensities(plain: string, keywords: readonly string[], wordCount: number): KeywordDensity[] {
  return keywords.map((keyword, idx) => {
    const occurrences = countKeywordOccurrences(plain, keyword);
    const density = wordCount > 0 ? round2((occurrences / wordCount) * 100) : 0;
    const primary = idx === 0;
    let status: DensityStatus;
    if (primary) status = densityStatus(density);
    else status = occurrences === 0 ? "needs_improvement" : density <= DENSITY_RANGE.max ? "passed" : "failed";
    const message =
      occurrences === 0
        ? `"${keyword}" does not appear in the content.`
        : `"${keyword}" appears ${occurrences} time(s) (${density}%).`;
    return { keyword, primary, occurrences, density, status, message };
  });
}

/** The normalised keyword starts within the first half of the normalised title. */
export function keywordNearTitleStart(title: string, keyword: string): boolean {
  const t = keywordTokens(title);
  const k = keywordTokens(keyword);
  if (!k.length || t.length < k.length) return false;
  for (let i = 0; i <= t.length - k.length; i++) {
    if (k.every((tok, j) => t[i + j] === tok)) return i < t.length / 2;
  }
  return false;
}
