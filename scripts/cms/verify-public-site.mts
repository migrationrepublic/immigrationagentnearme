/**
 * End-to-end check of the PUBLIC Next.js site against what Google sees on
 * WordPress (blog-baseline.json + pages-baseline.json). Read-only: it only
 * requests pages from a running server.
 *
 *   pnpm next build && pnpm next start -p 3100
 *   pnpm tsx --conditions=react-server scripts/cms/verify-public-site.mts --base=http://localhost:3100
 *
 * For every WordPress URL: HTTP status at the exact /{slug}/ URL, the slashless
 * form redirecting to it, and the served <title>, description, robots, canonical
 * path, OG/Twitter, schema keywords and H1. The domain is not compared (the
 * site switches domain last); paths are.
 * Hard-coded pages (/, /about/, /contact/, /book-a-consultation/) are listed, not compared.
 */
import { readFileSync, writeFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const BASE =(process.argv.find((a) => a.startsWith("--base="))?.split("=")[1] ?? "http://localhost:3100").replace(/\/+$/, "");
// Vercel preview deployments sit behind Vercel's login: the project's automation bypass secret
// (VERCEL_AUTOMATION_BYPASS_SECRET in .env.local) is sent as a header to anything but localhost.
const HEADERS: Record<string, string> =
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET && !/\/\/(localhost|127\.0\.0\.1)\b/.test(BASE) ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : {};
const { parseLiveHead, liveKeywords } = await import("../../src/modules/cms/services/wp-import");
const { decodeEntities } = await import("../../src/modules/cms/core/text");
const { HARDCODED_PAGE_PATHS, publicRedirect } = await import("../../src/modules/cms/core/public-paths");
const { MAX_FOCUS_KEYWORDS } = await import("../../src/modules/cms/core/keywords");

type Head = ReturnType<typeof parseLiveHead> & { h1?: string[] };
type Item = { wpId: number; path: string; head: Head; content?: { headings: string[] } };
const items: Item[] = [];
for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const)
  for (const b of JSON.parse(readFileSync(`migration/wordpress/${file}`, "utf8"))[key] as Item[]) if (!items.some((x) => x.path === b.path)) items.push(b);
// The 403 URL is served by page 3582 (owner's decision 2026-12-06); its baseline is in pages-baseline.json.
for (const b of JSON.parse(readFileSync("migration/wordpress/pages-baseline.json", "utf8")).pages as Item[]) {
  const i = items.findIndex((x) => x.path === b.path);
  if (i >= 0) items[i] = b;
}

const norm = (s: string) => decodeEntities(s ?? "").replace(/\s+/g, " ").trim();
const pathOf = (u: string) => {
  try {
    return new URL(u).pathname;
  } catch {
    return u;
  }
};
const robotsSet = (s: string) => norm(s).toLowerCase().split(/\s*,\s*/).filter(Boolean).sort().join(", ");
const FIELDS: [string, (h: Head) => string][] = [
  ["title", (h) => norm(h.title)],
  ["description", (h) => norm(h.description)],
  ["robots", (h) => robotsSet(h.robots)],
  ["canonical path", (h) => pathOf(h.canonical)],
  ["og:title", (h) => norm(h.ogTitle)],
  ["og:description", (h) => norm(h.ogDescription)],
  ["twitter:title", (h) => norm(h.twitterTitle)],
  ["twitter:description", (h) => norm(h.twitterDescription)],
  ["schema keywords", (h) => liveKeywords(h.keywords).slice(0, MAX_FOCUS_KEYWORDS).join(" | ")],
];
const h1Of = (html: string) => {
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  return m ? norm(m[1].replace(/<[^>]+>/g, "")) : "";
};

const diffs: Record<string, string[]> = {};
const add = (k: string, v: string) => (diffs[k] ??= []).push(v);
const skipped: string[] = [];
let ok = 0;

async function check(b: Item) {
  if (HARDCODED_PAGE_PATHS.has(b.path)) {
    skipped.push(b.path);
    return;
  }
  const res = await fetch(BASE + b.path, { headers: HEADERS, redirect: "manual" });
  if (res.status !== 200) return add("status", `${b.path}: ${res.status} ${res.headers.get("location") ?? ""}`);
  const html = await res.text();
  const served = parseLiveHead(html) as Head;
  let bad = false;
  for (const [name, get] of FIELDS)
    if (get(b.head) !== get(served)) {
      add(name, `${b.path}\n      live: ${get(b.head)}\n      site: ${get(served)}`);
      bad = true;
    }
  const liveH1 = norm(b.content?.headings?.find((h) => h.startsWith("h1: "))?.slice(4) ?? b.head.h1?.[0] ?? "");
  if (liveH1 && liveH1 !== h1Of(html)) {
    add("H1", `${b.path}: live "${liveH1}" site "${h1Of(html)}"`);
    bad = true;
  }
  const bare = await fetch(BASE + b.path.replace(/\/$/, ""), { headers: HEADERS, redirect: "manual" });
  // App routes (e.g. /blog) keep both forms; their canonical names the slash form.
  if (publicRedirect(b.path.replace(/\/$/, "")) && (bare.status !== 308 || pathOf(bare.headers.get("location") ?? "") !== b.path)) {
    add("slashless redirect", `${b.path}: ${bare.status} → ${bare.headers.get("location")}`);
    bad = true;
  }
  if (!bad) ok++;
}

const queue = [...items];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let b = queue.shift(); b; b = queue.shift()) await check(b).catch((e) => add("error", `${b!.path}: ${(e as Error).message}`));
  })
);

writeFileSync("migration/wordpress/public-site-diff.json", JSON.stringify({ checkedAt: new Date().toISOString(), base: BASE, ok, skipped, differences: diffs }, null, 2));
console.log(`Checked ${items.length - skipped.length} WordPress URLs on ${BASE}: ${ok} identical. Hard-coded (not compared): ${skipped.join(", ")}\n`);
for (const k of ["status", "slashless redirect", ...FIELDS.map(([n]) => n), "H1", "error"]) {
  const l = diffs[k] ?? [];
  console.log(`${l.length ? "✗" : "✓"} ${k.padEnd(20)} ${l.length ? `${l.length} differ — e.g. ${l[0]}` : "identical"}`);
}
console.log("\nFull report: migration/wordpress/public-site-diff.json");
process.exit(0);
