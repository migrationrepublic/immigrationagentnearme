import { handler, readJson, json } from "@/modules/cms/services/api";
import { createAuthor, listAuthors, updateAuthor } from "@/modules/cms/services/authors";
import { SeoError } from "@/modules/cms/services/errors";

export const GET = handler("post.read", async () => ({ items: await listAuthors() }));
export const POST = handler("authors.manage", async ({ req, user, meta }) => json({ item: await createAuthor(await readJson(req), user, meta) }, 201));
export const PATCH = handler("authors.manage", async ({ req, user, meta }) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new SeoError(422, "validation_error", "Choose an author.");
  return { item: await updateAuthor(id, await readJson(req), user, meta) };
});
