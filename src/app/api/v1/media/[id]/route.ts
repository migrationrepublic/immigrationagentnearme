import { handler, readJson } from "@/modules/cms/services/api";
import { deleteMedia, getMedia, updateMedia } from "@/modules/cms/services/media";
type P = { id: string };

export const GET = handler<P>("post.read", async ({ params }) => ({ item: await getMedia(params.id) }));
export const PATCH = handler<P>("media.edit", async ({ req, user, params, meta }) => ({ item: await updateMedia(params.id, await readJson(req), user, meta) }));
export const DELETE = handler<P>("media.delete", async ({ user, params, meta }) => {
  await deleteMedia(params.id, user, meta);
  return { deleted: true };
});
