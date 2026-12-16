/**
 * Local link test: opens every WordPress URL on a running build, collects every
 * link on those pages and requests each internal one. Read-only.
 *
 *   $env:NEXT_PUBLIC_SITE_URL="http://localhost:3100"; pnpm next build; pnpm next start -p 3100
 *   pnpm tsx scripts/cms/check-site-links.mts --base=http://localhost:3100
 *
 * Reports: links still pointing at the WordPress site (pages, not /wp-… files),
 * internal links that end in 404/5xx, and internal links that redirect (with
 * where to), so every page can be clicked through locally.
 */
import { readFileSync, writeFileSync } from "node:fs";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const BASE = (process.argv.find((a) => a.startsWith("--base="))?.split("=")[1] ?? "http://localhost:3100").replace(/\/+$/, "");
// Vercel preview deployments sit behind Vercel's login: the project's automation bypass secret
// (VERCEL_AUTOMATION_BYPASS_SECRET in .env.local) is sent as a header to anything but localhost.
const HEADERS: Record<string, string> =
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET && !/\/\/(localhost|127\.0\.0\.1)\b/.test(BASE) ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : {};
const WP = /^https?:\/\/(www\.)?migrationrepublic\.com\.au/i;

const paths = new Set<string>();
for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const)
  for (const b of JSON.parse(readFileSync(`migration/wordpress/${file}`, "utf8"))[key] as { path: string }[]) paths.add(b.path);

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#0?38;/g, "&");
const linksOn = new Map<string, Set<string>>(); // link → pages it is on
const toWordPress = new Map<string, Set<string>>();
const pageErrors: string[] = [];

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: n }, async () => { for (let x = q.shift(); x !== undefined; x = q.shift()) await fn(x); }));
}

await pool([...paths], 6, async (path) => {
  const res = await fetch(BASE + path, { headers: HEADERS, redirect: "follow" }).catch((e) => ({ ok: false, status: String(e) }) as unknown as Response);
  if (!res.ok) return void pageErrors.push(`${path}: ${res.status}`);
  const html = await res.text();
  for (const m of html.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"'#]+)[^"']*["']/gi)) {
    const href = decode(m[1].trim());
    if (/^(mailto|tel|javascript|data|sms|whatsapp):/i.test(href)) continue;
    if (WP.test(href)) {
      if (/^https?:\/\/[^/]+\/wp-/i.test(href)) continue; // files, served from WordPress until moved
      (toWordPress.get(href) ?? toWordPress.set(href, new Set()).get(href)!).add(path);
      continue;
    }
    let url: URL;
    try {
      url = new URL(href, BASE + path);
    } catch {
      continue;
    }
    if (url.origin !== new URL(BASE).origin) continue; // other sites
    if (/^\/(_next|wp-)/.test(url.pathname)) continue;
    const key = url.pathname + url.search;
    (linksOn.get(key) ?? linksOn.set(key, new Set()).get(key)!).add(path);
  }
});

const broken: string[] = [];
const redirects: string[] = [];
await pool([...linksOn.keys()], 8, async (link) => {
  const res = await fetch(BASE + link, { headers: HEADERS, redirect: "manual" }).catch(() => null);
  const on = [...linksOn.get(link)!];
  const where = `${on.length} page(s), e.g. ${on[0]}`;
  if (!res) return void broken.push(`${link}  (no answer)  on ${where}`);
  if (res.status >= 300 && res.status < 400) {
    const to = res.headers.get("location") ?? "";
    const final = await fetch(new URL(to, BASE + link), { headers: HEADERS, redirect: "follow" }).catch(() => null);
    if (!final || !final.ok) broken.push(`${link} → ${to} → ${final?.status ?? "no answer"}  on ${where}`);
    else redirects.push(`${link} → ${new URL(to, BASE).pathname} (${res.status})  on ${where}`);
  } else if (!res.ok) broken.push(`${link}  ${res.status}  on ${where}`);
});

broken.sort();
redirects.sort();
const wp = [...toWordPress].map(([l, on]) => `${l}  on ${on.size} page(s), e.g. ${[...on][0]}`).sort();
writeFileSync("migration/wordpress/site-links-report.json", JSON.stringify({ checkedAt: new Date().toISOString(), base: BASE, pages: paths.size, pageErrors, internalLinks: linksOn.size, broken, redirects, toWordPress: wp }, null, 2));
console.log(`Pages opened: ${paths.size - pageErrors.length}/${paths.size}${pageErrors.length ? `  ✗ ${pageErrors.slice(0, 5).join(", ")}` : ""}`);
console.log(`Internal links checked: ${linksOn.size}`);
console.log(`${broken.length ? "✗" : "✓"} broken (404/5xx): ${broken.length}${broken.length ? "\n    " + broken.slice(0, 15).join("\n    ") : ""}`);
console.log(`  redirecting: ${redirects.length}${redirects.length ? "\n    " + redirects.slice(0, 10).join("\n    ") : ""}`);
console.log(`${wp.length ? "✗" : "✓"} page links still going to migrationrepublic.com.au: ${wp.length}${wp.length ? "\n    " + wp.slice(0, 10).join("\n    ") : ""}`);
console.log("\nFull report: migration/wordpress/site-links-report.json");
process.exit(0);
