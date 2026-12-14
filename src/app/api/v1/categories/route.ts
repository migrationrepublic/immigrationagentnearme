import { handler, readJson, json } from "@/modules/cms/services/api";
import { createTerm, deleteTerm, listTerms, updateTerm } from "@/modules/cms/services/taxonomy";
import { SeoError } from "@/modules/cms/services/errors";

const idOf = (req: Request) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new SeoError(422, "validation_error", "Choose a category.");
  return id;
};
export const GET = handler("post.read", async () => ({ items: await listTerms("category") }));
export const POST = handler("taxonomy.manage", async ({ req, user, meta }) => json({ item: await createTerm("category", await readJson(req), user, meta) }, 201));
export const PATCH = handler("taxonomy.manage", async ({ req, user, meta }) => ({ item: await updateTerm("category", idOf(req), await readJson(req), user, meta) }));
export const DELETE = handler("taxonomy.manage", async ({ req, user, meta }) => {
  await deleteTerm("category", idOf(req), user, meta);
  return { deleted: true };
});
