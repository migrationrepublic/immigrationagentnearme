import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { SITE_URL } from "@/config/site";
import { normalizePath, matchRedirect } from "../core/redirect-rules";
import { extractLinks, hostOf, stripTags } from "../core/text";
import { keywordTokens } from "../core/keywords";
import { db, must } from "./db";
import { logAudit } from "./audit";
import type { SeoUser } from "./auth";

/** Internal link graph, reports, suggestions, duplicates and the link checker (spec §13). */

const SITE_HOST = new URL(SITE_URL).host.replace(/^www\./, "");
const TRACKING = /^(utm_|gclid$|fbclid$|mc_|msclkid$)/i;

export function normalizeUrl(href: string): { normalized: string; internal: boolean; path: string | null } | null {
  const h = href.trim();
  if (!h || h.startsWith("#") || /^(mailto|tel|javascript|data):/i.test(h)) return null;
  let u: URL;
  try {
    u = new URL(h, SITE_URL);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  const host = u.host.toLowerCase().replace(/^www\./, "");
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  const internal = host === SITE_HOST;
  return { normalized: `${host}${path}${u.search}`, internal, path: internal ? normalizePath(u.pathname) : null };
}

interface PathIndex {
  byPath: Map<string, { id: string; status: string }>;
}

async function pathIndex(): Promise<PathIndex> {
  const rows = must(await db().from("seo_posts").select("id, slug, legacy_path, status").neq("status", "trashed"), "index posts") as {
    id: string;
    slug: string;
    legacy_path: string | null;
    status: string;
  }[];
  const byPath = new Map<string, { id: string; status: string }>();
  for (const r of rows) byPath.set(normalizePath(r.legacy_path ?? `/${r.slug}/`), { id: r.id, status: r.status });
  return { byPath };
}

export async function reindexPostLinks(postId: string, idx?: PathIndex): Promise<void> {
  const post = must(await db().from("seo_posts").select("body_html").eq("id", postId).maybeSingle(), "index links") as { body_html: string } | null;
  if (!post) return;
  const index = idx ?? (await pathIndex());
  const old = must(await db().from("seo_links").select("target_url_normalized, last_status, redirect_target, last_checked_at").eq("source_post_id", postId), "index links") as {
    target_url_normalized: string;
    last_status: number | null;
    redirect_target: string | null;
    last_checked_at: string | null;
  }[];
  const keep = new Map(old.map((o) => [o.target_url_normalized, o]));
  const rows = extractLinks(post.body_html)
    .map((l, position) => {
      const n = normalizeUrl(l.href);
      if (!n) return null;
      const target = n.internal && n.path ? index.byPath.get(n.path) : undefined;
      const prev = keep.get(n.normalized);
      return {
        source_post_id: postId,
        target_url: l.href.slice(0, 2000),
        target_url_normalized: n.normalized.slice(0, 2000),
        target_post_id: target?.id ?? null,
        is_internal: n.internal,
        anchor_text: l.text.slice(0, 500),
        rel: l.rel || null,
        position,
        last_status: prev?.last_status ?? null,
        redirect_target: prev?.redirect_target ?? null,
        last_checked_at: prev?.last_checked_at ?? null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  must(await db().from("seo_links").delete().eq("source_post_id", postId), "index links");
  if (rows.length) must(await db().from("seo_links").insert(rows), "index links");
}

export async function rebuildAllLinks(actor: SeoUser | null): Promise<{ posts: number }> {
  const idx = await pathIndex();
  const ids = must(await db().from("seo_posts").select("id").neq("status", "trashed"), "rebuild links") as { id: string }[];
  for (const { id } of ids) await reindexPostLinks(id, idx);
  if (actor) await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "links.rebuild", entityType: "links", afterState: { posts: ids.length } });
  return { posts: ids.length };
}

// ── Reports ──────────────────────────────────────────────────────────────────
export async function linksReport() {
  const [orphansRes, linksRes, redirectsRes, postsRes] = await Promise.all([
    db().from("seo_post_list").select("id, title, slug, legacy_path").eq("status", "published").eq("links_incoming", 0).order("title").limit(500),
    db().from("seo_links").select("id, source_post_id, target_url, target_url_normalized, target_post_id, anchor_text, last_status").eq("is_internal", true).limit(5000),
    db().from("seo_redirects").select("*").eq("active", true),
    db().from("seo_posts").select("id, title, status, slug, legacy_path"),
  ]);
  const posts = new Map(((postsRes.data ?? []) as { id: string; title: string; status: string; slug: string; legacy_path: string | null }[]).map((p) => [p.id, p]));
  const rules = (redirectsRes.data ?? []) as Parameters<typeof matchRedirect>[0][number][];
  const broken: unknown[] = [];
  const redirected: unknown[] = [];
  for (const l of (linksRes.data ?? []) as { id: number; source_post_id: string; target_url: string; target_url_normalized: string; target_post_id: string | null; anchor_text: string; last_status: number | null }[]) {
    const source = posts.get(l.source_post_id);
    if (!source || source.status !== "published") continue;
    const path = normalizePath(l.target_url_normalized.replace(/^[^/]*/, "") || "/");
    const rule = matchRedirect(rules, path);
    if (rule && rule.target_url) {
      redirected.push({ id: l.id, source: { id: source.id, title: source.title }, current: l.target_url, updateTo: rule.target_url });
      continue;
    }
    const target = l.target_post_id ? posts.get(l.target_post_id) : null;
    const isAppPath = path === "/" || /^\/(tools|blog|book|pricing|visas|category|author|tag)(\/|$)/.test(path) || /^\/(wp-content|images|favicon)/.test(path);
    let status: string | null = null;
    if ((l.last_status ?? 0) >= 400) status = String(l.last_status);
    else if (!target && !isAppPath) status = "No such post";
    else if (target && target.status !== "published") status = "Not published";
    if (status) broken.push({ id: l.id, source: { id: source.id, title: source.title }, target: l.target_url, anchor: l.anchor_text, status });
  }
  return {
    orphans: ((orphansRes.data ?? []) as { id: string; title: string; slug: string; legacy_path: string | null }[]).map((o) => ({
      ...o,
      url: SITE_URL + (o.legacy_path ?? `/${o.slug}/`),
    })),
    broken,
    redirected,
  };
}

export async function notFoundReport(days = 90) {
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const rows = must(await db().from("seo_not_found_daily").select("path, day, hits").gte("day", since).limit(10000), "load the 404 log") as { path: string; day: string; hits: number }[];
  const by = new Map<string, { path: string; hits: number; first: string; last: string }>();
  for (const r of rows) {
    const e = by.get(r.path) ?? { path: r.path, hits: 0, first: r.day, last: r.day };
    e.hits += r.hits;
    if (r.day < e.first) e.first = r.day;
    if (r.day > e.last) e.last = r.day;
    by.set(r.path, e);
  }
  return [...by.values()].sort((a, b) => b.hits - a.hits);
}

// ── Per-post panel ───────────────────────────────────────────────────────────
const jaccard = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
};

export async function postLinks(postId: string) {
  const [incomingRes, outgoingRes, postRes] = await Promise.all([
    db().from("seo_links").select("source_post_id, anchor_text, seo_posts!seo_links_source_post_id_fkey(id, title, status)").eq("target_post_id", postId),
    db().from("seo_links").select("target_url, target_post_id, is_internal, anchor_text, last_status").eq("source_post_id", postId).order("position"),
    db().from("seo_posts").select("id, title, body_html, primary_category_id, seo:seo_post_seo(focus_keyword), tags:seo_post_tags(tag_id)").eq("id", postId).maybeSingle(),
  ]);
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const incoming = ((incomingRes.data ?? []) as any[])
    .filter((l) => l.seo_posts?.status === "published" && l.source_post_id !== postId)
    .filter((l, i, a) => a.findIndex((x) => x.source_post_id === l.source_post_id) === i)
    .map((l) => ({ id: l.seo_posts.id, title: l.seo_posts.title, anchor: l.anchor_text }));
  const outgoing = (outgoingRes.data ?? []) as any[];
  const post = postRes.data as any;
  if (!post) return { incoming, outgoing, suggestions: [] };

  const linked = new Set(outgoing.map((o) => o.target_post_id).filter(Boolean));
  const candidates = must(
    await db()
      .from("seo_post_list")
      .select("id, title, slug, legacy_path, focus_keyword, primary_category_id, is_cornerstone, links_incoming, robots_index")
      .eq("status", "published")
      .eq("robots_index", true)
      .neq("id", postId)
      .limit(2000),
    "load link suggestions"
  ) as any[];
  const tagRows = must(await db().from("seo_post_tags").select("post_id, tag_id"), "load link suggestions") as { post_id: string; tag_id: string }[];
  const tagsBy = new Map<string, Set<string>>();
  for (const t of tagRows) (tagsBy.get(t.post_id) ?? tagsBy.set(t.post_id, new Set()).get(t.post_id)!).add(t.tag_id);
  const myTags = new Set(((post.tags ?? []) as any[]).map((t) => t.tag_id));
  const myTokens = new Set(keywordTokens(`${post.title} ${post.seo?.focus_keyword ?? ""}`).filter((w) => w.length > 2));
  const bodyLower = stripTags(post.body_html ?? "").toLowerCase();
  const suggestions = candidates
    .filter((c) => !linked.has(c.id))
    .map((c) => {
      const tokens = new Set(keywordTokens(`${c.title} ${c.focus_keyword ?? ""}`).filter((w) => w.length > 2));
      const shared = [...(tagsBy.get(c.id) ?? [])].filter((t) => myTags.has(t)).length;
      const sameCat = !!c.primary_category_id && c.primary_category_id === post.primary_category_id;
      const orphan = Number(c.links_incoming) === 0;
      const score = 5 * jaccard(myTokens, tokens) + (sameCat ? 2 : 0) + shared + (orphan ? 1 : 0) + (c.is_cornerstone ? 1 : 0);
      const reasons = [sameCat && "same category", shared && `${shared} shared tag(s)`, orphan && "orphan", c.is_cornerstone && "pillar content", jaccard(myTokens, tokens) > 0 && "similar topic"].filter(Boolean);
      const anchors = [c.focus_keyword, c.title].filter((a: string | null) => a && bodyLower.includes(a.toLowerCase()));
      return { id: c.id, title: c.title, url: SITE_URL + (c.legacy_path ?? `/${c.slug}/`), score: Math.round(score * 100) / 100, reason: reasons.join(", "), anchors };
    })
    .filter((s) => s.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
  /* eslint-enable @typescript-eslint/no-explicit-any */
  return { incoming, outgoing, suggestions };
}

function shingles(text: string): Set<string> {
  const w = keywordTokens(text);
  const out = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
}

export async function duplicatePosts(postId: string) {
  const me = must(await db().from("seo_posts").select("id, post_type, body_html").eq("id", postId).maybeSingle(), "find similar content") as {
    id: string;
    post_type: string;
    body_html: string;
  } | null;
  if (!me) return [];
  const mine = shingles(stripTags(me.body_html));
  if (mine.size < 20) return [];
  const others = must(
    await db().from("seo_posts").select("id, title, body_html").neq("id", postId).eq("post_type", me.post_type).neq("status", "trashed").order("modified_at", { ascending: false }).limit(500),
    "find similar content"
  ) as { id: string; title: string; body_html: string }[];
  return others
    .map((o) => ({ id: o.id, title: o.title, similarity: Math.round(jaccard(mine, shingles(stripTags(o.body_html))) * 100) }))
    .filter((o) => o.similarity >= 40)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 10);
}

// ── External link checker (cron) ─────────────────────────────────────────────
function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

/** SSRF guard: resolves DNS and refuses private, loopback and link-local targets. */
export async function isSafeToFetch(url: string): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (isIP(host)) return !isPrivateIp(host);
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

async function checkOne(url: string): Promise<{ status: number; redirect: string | null }> {
  const attempt = async (method: "HEAD" | "GET") => {
    const res = await fetch(url, { method, redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (compatible; SEOAdminLinkChecker/1.0)" } });
    return { status: res.status, redirect: res.status >= 300 && res.status < 400 ? res.headers.get("location") : null };
  };
  let r = await attempt("HEAD");
  if ([403, 405, 501].includes(r.status)) r = await attempt("GET");
  return r;
}

export async function checkExternalLinks(limit = 60): Promise<{ checked: number }> {
  const rows = must(
    await db().from("seo_links").select("id, target_url").eq("is_internal", false).order("last_checked_at", { ascending: true, nullsFirst: true }).limit(limit),
    "check links"
  ) as { id: number; target_url: string }[];
  for (const r of rows) {
    let status = 0;
    let redirect: string | null = null;
    if (await isSafeToFetch(r.target_url)) {
      try {
        ({ status, redirect } = await checkOne(r.target_url));
      } catch {
        status = 0;
      }
    }
    await db().from("seo_links").update({ last_status: status || null, redirect_target: redirect, last_checked_at: new Date().toISOString() }).eq("id", r.id);
  }
  return { checked: rows.length };
}

export const _test = { isPrivateIp, hostOf };
