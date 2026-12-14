import "server-only";
import { validateSchemaGraph } from "../core/schema";
import { decodeEntities } from "../core/text";
import { db } from "./db";
import { loadPost } from "./post-data";
import { buildPostHead } from "./seo-head";
import { isSafeToFetch } from "./links";

/** Live page verification (spec §11.3). */

const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

export async function queueLiveVerification(postId: string, delayMs = 60_000): Promise<void> {
  const { error } = await db()
    .from("seo_live_verifications")
    .upsert({ post_id: postId, due_at: new Date(Date.now() + delayMs).toISOString(), checked_at: null, ok: null, problems: null }, { onConflict: "post_id" });
  if (error) console.error("[cms/verify] queue failed:", error);
}

const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => decodeEntities(m[1] ?? "").trim());

export function parseHead(html: string) {
  const metaContent = (name: string) =>
    all(html, new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']`, "gi")).concat(
      all(html, new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`, "gi"))
    );
  return {
    titles: all(html, /<title[^>]*>([\s\S]*?)<\/title>/gi),
    canonicals: all(html, /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']*)["']/gi),
    descriptions: metaContent("description"),
    robots: metaContent("robots"),
    h1s: all(html, /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi),
    jsonLd: [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]),
  };
}

export async function verifyLive(postId: string): Promise<{ ok: boolean; problems: string[]; checked_at: string }> {
  const row = await loadPost(postId);
  const head = await buildPostHead(row);
  const url = head.canonical;
  const problems: string[] = [];
  if (row.status !== "published") problems.push("The post is not published.");
  else if (!(await isSafeToFetch(url))) problems.push("The live URL cannot be fetched from the server.");
  else {
    try {
      const res = await fetch(url, { headers: { "user-agent": GOOGLEBOT }, redirect: "manual", signal: AbortSignal.timeout(10_000) });
      if (res.status !== 200) problems.push(`The live page answered HTTP ${res.status} (expected 200).`);
      else {
        const h = parseHead(await res.text());
        if (h.titles.length !== 1) problems.push(`Found ${h.titles.length} <title> tags (expected 1).`);
        if (h.canonicals.length !== 1) problems.push(`Found ${h.canonicals.length} canonical tags (expected 1).`);
        if (h.h1s.length !== 1) problems.push(`Found ${h.h1s.length} <h1> tags (expected 1).`);
        if (h.titles[0] && h.titles[0] !== head.title) problems.push(`The live title differs: "${h.titles[0]}".`);
        if (h.canonicals[0] && h.canonicals[0] !== head.canonical) problems.push(`The live canonical differs: ${h.canonicals[0]}.`);
        if (head.description && h.descriptions[0] !== head.description) problems.push("The live meta description differs from the saved one.");
        if (!head.description && h.descriptions.length) problems.push("A meta description is printed although none is saved.");
        const liveIndex = !/noindex/i.test(h.robots.join(","));
        if (liveIndex !== !head.robots.startsWith("noindex")) problems.push("The live robots index setting differs from the saved one.");
        let article = false;
        for (const block of h.jsonLd) {
          try {
            const parsed = JSON.parse(block);
            const v = validateSchemaGraph(parsed);
            if (v.errors.length) problems.push(`Structured data error: ${v.errors[0]}`);
            const nodes = Array.isArray(parsed["@graph"]) ? parsed["@graph"] : [parsed];
            if (nodes.some((n: Record<string, unknown>) => n["@id"] === `${head.canonical}#richSnippet`)) article = true;
          } catch {
            problems.push("A JSON-LD block is not valid JSON.");
          }
        }
        if (!article) problems.push(`No article node with ${head.canonical}#richSnippet was found.`);
      }
    } catch {
      problems.push("The live page could not be reached.");
    }
  }
  const checked_at = new Date().toISOString();
  await db().from("seo_live_verifications").upsert({ post_id: postId, due_at: checked_at, checked_at, ok: problems.length === 0, problems }, { onConflict: "post_id" });
  return { ok: problems.length === 0, problems, checked_at };
}

export async function getLiveVerification(postId: string) {
  const { data } = await db().from("seo_live_verifications").select("*").eq("post_id", postId).maybeSingle();
  return data;
}

export async function runDueVerifications(limit = 10): Promise<number> {
  const { data } = await db().from("seo_live_verifications").select("post_id").is("checked_at", null).lte("due_at", new Date().toISOString()).limit(limit);
  const rows = (data ?? []) as { post_id: string }[];
  for (const r of rows) {
    try {
      await verifyLive(r.post_id);
    } catch (err) {
      console.error("[cms/verify] failed:", r.post_id, err);
    }
  }
  return rows.length;
}
