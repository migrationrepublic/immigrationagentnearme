import { handler, readJson, json } from "@/modules/cms/services/api";
import { deleteRedirect, listRedirects, saveRedirect } from "@/modules/cms/services/redirects";
import { SeoError } from "@/modules/cms/services/errors";

export const GET = handler("redirects.edit", async () => ({ items: await listRedirects() }));
export const POST = handler("redirects.edit", async ({ req, user, meta }) => json({ item: await saveRedirect(await readJson(req), user, meta) }, 201));
export const PATCH = handler("redirects.edit", async ({ req, user, meta }) => ({ item: await saveRedirect(await readJson(req), user, meta) }));
export const DELETE = handler("redirects.edit", async ({ req, user, meta }) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new SeoError(422, "validation_error", "Choose a redirect.");
  await deleteRedirect(id, user, meta);
  return { deleted: true };
});
