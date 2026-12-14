import { handler } from "@/modules/cms/services/api";
import { getRevision } from "@/modules/cms/services/posts";
import { SeoError } from "@/modules/cms/services/errors";

export const GET = handler<{ id: string; no: string }>("post.read", async ({ params }) => {
  const no = Number(params.no);
  if (!Number.isInteger(no) || no < 1) throw new SeoError(404, "not_found", "That revision does not exist.");
  return getRevision(params.id, no);
});
