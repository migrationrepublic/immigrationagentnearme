import { getIndexingSettings } from "@/modules/cms/services/indexing";

/** Public IndexNow key file (reached via the /{key}.txt rewrite). */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }): Promise<Response> {
  const { key } = await ctx.params;
  try {
    const s = await getIndexingSettings();
    if (/^[a-f0-9]{32}$/.test(key) && key === s.indexnowKey) {
      return new Response(s.indexnowKey, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
    }
  } catch (err) {
    console.error("[cms/indexnow-key]", err);
  }
  return new Response("Not found", { status: 404 });
}
