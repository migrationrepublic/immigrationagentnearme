/** robots.txt validation, required rules, Google-style tester and line diff (spec §12.2). Browser-safe. */

export const ROBOTS_MAX_BYTES = 500 * 1024;
export const REQUIRED_DISALLOWS = ["/admin/", "/seo-admin/", "/api/"];
export const AI_CRAWLERS = ["GPTBot", "ClaudeBot", "PerplexityBot", "CCBot", "Google-Extended"] as const;
export const TESTER_AGENTS = ["Googlebot", "Bingbot", ...AI_CRAWLERS, "*"] as const;

const DIRECTIVES = new Set(["user-agent", "allow", "disallow", "sitemap", "crawl-delay"]);

interface Rule {
  allow: boolean;
  path: string;
  line: number;
}
interface Group {
  agents: string[];
  rules: Rule[];
}

export function parseRobots(content: string): { groups: Group[]; sitemaps: string[] } {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  content.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) return;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) return;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      return;
    }
    lastWasAgent = false;
    if (key === "sitemap") sitemaps.push(value);
    else if ((key === "allow" || key === "disallow") && current) current.rules.push({ allow: key === "allow", path: value, line: idx + 1 });
  });
  return { groups, sitemaps };
}

function ruleRegex(path: string): RegExp {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path)
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export interface RobotsTestResult {
  allowed: boolean;
  rule: string | null;
  agent: string | null;
}

/** Google's matching: most specific agent group (fallback "*"), longest rule wins, Allow wins ties. */
export function testRobots(content: string, path: string, userAgent: string): RobotsTestResult {
  const { groups } = parseRobots(content);
  const ua = userAgent.toLowerCase();
  let best: Group[] = [];
  let bestLen = -1;
  for (const g of groups) {
    for (const a of g.agents) {
      if (a !== "*" && ua.includes(a) && a.length > bestLen) {
        best = [g];
        bestLen = a.length;
      } else if (a !== "*" && ua.includes(a) && a.length === bestLen && !best.includes(g)) best.push(g);
    }
  }
  if (!best.length) best = groups.filter((g) => g.agents.includes("*"));
  if (!best.length) return { allowed: true, rule: null, agent: null };
  const rules = best.flatMap((g) => g.rules).filter((r) => r.path !== "");
  let match: Rule | null = null;
  for (const r of rules) {
    if (!ruleRegex(r.path).test(path)) continue;
    const len = r.path.replace(/[*$]/g, "").length;
    const mlen = match ? match.path.replace(/[*$]/g, "").length : -1;
    if (len > mlen || (len === mlen && r.allow && match && !match.allow)) match = r;
  }
  return {
    allowed: !match || match.allow,
    rule: match ? `${match.allow ? "Allow" : "Disallow"}: ${match.path}` : null,
    agent: bestLen > 0 ? best[0].agents.find((a) => ua.includes(a)) ?? null : "*",
  };
}

export interface RobotsValidation {
  errors: string[];
  dangers: string[];
  warnings: string[];
}

export interface RobotsValidateContext {
  /** Paths of published noindex posts (robots.txt must not hide their noindex). */
  noindexPaths?: string[];
  samplePostPath?: string;
}

export function validateRobots(content: string, ctx: RobotsValidateContext = {}): RobotsValidation {
  const errors: string[] = [];
  const dangers: string[] = [];
  const warnings: string[] = [];
  if (new TextEncoder().encode(content).length > ROBOTS_MAX_BYTES) errors.push("robots.txt is larger than 500 KiB.");
  let seenAgent = false;
  content.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) return;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m || !DIRECTIVES.has(m[1].toLowerCase())) {
      errors.push(`Line ${idx + 1}: "${raw.trim()}" is not a valid robots.txt directive.`);
      return;
    }
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") seenAgent = true;
    if ((key === "allow" || key === "disallow") && !seenAgent) errors.push(`Line ${idx + 1}: ${m[1]} must come after a User-agent line.`);
    if (key === "sitemap" && !/^https?:\/\//i.test(value)) errors.push(`Line ${idx + 1}: the Sitemap URL must be absolute.`);
    if (key === "crawl-delay") warnings.push(`Line ${idx + 1}: Crawl-delay is ignored by Google.`);
  });

  if (!testRobots(content, "/", "*").allowed) dangers.push("All crawlers are blocked from the whole site.");
  const gb = (p: string) => !testRobots(content, p, "Googlebot").allowed;
  const samples: [string, string][] = [
    ["/blog/", "the blog"],
    [ctx.samplePostPath ?? "/example-post/", "your posts and pages"],
    ["/_next/static/chunks/main.js", "the site's JavaScript and CSS (/_next/static/)"],
    ["/wp-content/uploads/2026/01/example.webp", "images (/wp-content/uploads/)"],
    ["/media/example.webp", "/media/"],
    ["/uploads/example.webp", "/uploads/"],
  ];
  for (const [p, label] of samples) if (gb(p)) dangers.push(`Googlebot is blocked from ${label}.`);
  if (gb("/")) warnings.push("Googlebot is blocked from the whole site.");
  if (!testRobots(content, "/", "Bingbot").allowed) warnings.push("Bingbot is blocked from the whole site.");
  for (const p of ctx.noindexPaths ?? []) {
    if (gb(p)) warnings.push(`${p} is set to noindex but robots.txt blocks it, so Google cannot see the noindex.`);
  }
  return { errors, dangers: [...new Set(dangers)], warnings };
}

/** Adds Disallow: /admin/, /seo-admin/ and /api/ to the "*" group when missing. */
export function ensureRequiredRules(content: string): string {
  const lines = content.replace(/\s+$/, "").split(/\r?\n/);
  const starIdx = lines.findIndex((l) => /^\s*user-agent\s*:\s*\*\s*$/i.test(l.replace(/#.*$/, "")));
  const { groups } = parseRobots(content);
  const star = groups.find((g) => g.agents.includes("*"));
  const missing = REQUIRED_DISALLOWS.filter((p) => !star?.rules.some((r) => !r.allow && r.path === p));
  if (!missing.length) return content.endsWith("\n") ? content : content + "\n";
  const add = missing.map((p) => `Disallow: ${p}`);
  if (starIdx === -1) return ["User-agent: *", ...add, "", ...lines].join("\n").replace(/\n+$/, "") + "\n";
  let insertAt = starIdx + 1;
  while (insertAt < lines.length && /^\s*(user-agent|allow|disallow|crawl-delay)\s*:/i.test(lines[insertAt])) insertAt++;
  lines.splice(insertAt, 0, ...add);
  return lines.join("\n") + "\n";
}

/** Toggles a "User-agent: X / Disallow: /" group for an AI crawler. */
export function setAiCrawlerBlocked(content: string, agent: string, blocked: boolean): string {
  const lines = content.split(/\r?\n/);
  const re = new RegExp(`^\\s*user-agent\\s*:\\s*${agent.replace(/[-]/g, "\\-")}\\s*$`, "i");
  const idx = lines.findIndex((l) => re.test(l));
  if (blocked) {
    if (idx !== -1) return content;
    return content.replace(/\s+$/, "") + `\n\nUser-agent: ${agent}\nDisallow: /\n`;
  }
  if (idx === -1) return content;
  let end = idx + 1;
  while (end < lines.length && /^\s*(allow|disallow|crawl-delay)\s*:/i.test(lines[end])) end++;
  if (end < lines.length && lines[end].trim() === "") end++;
  lines.splice(idx, end - idx);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

export function isAiCrawlerBlocked(content: string, agent: string): boolean {
  const { groups } = parseRobots(content);
  return groups.some((g) => g.agents.includes(agent.toLowerCase()) && g.rules.some((r) => !r.allow && r.path === "/"));
}

export interface DiffLine {
  type: "same" | "add" | "del";
  text: string;
}

/** Line diff (LCS). */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split(/\r?\n/);
  const b = after.split(/\r?\n/);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: "del", text: a[i++] });
    else out.push({ type: "add", text: b[j++] });
  }
  while (i < a.length) out.push({ type: "del", text: a[i++] });
  while (j < b.length) out.push({ type: "add", text: b[j++] });
  return out;
}
