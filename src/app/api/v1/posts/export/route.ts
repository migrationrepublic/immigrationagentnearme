import { handler } from "@/modules/cms/services/api";
import { exportCsv, filtersFromSearch } from "@/modules/cms/services/post-list";

export const GET = handler("post.read", async ({ req, user }) => {
  const csv = await exportCsv(filtersFromSearch(new URL(req.url).searchParams), user);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="posts-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
});
