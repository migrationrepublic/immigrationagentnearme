import { handler, readJson, json } from "@/modules/cms/services/api";
import { listPosts, listCounts, filtersFromSearch } from "@/modules/cms/services/post-list";
import { createPost } from "@/modules/cms/services/posts";

/** GET /api/v1/posts — filtered list + view counts (post.read). POST — create (post.create). */
export const GET = handler("post.read", async ({ req, user }) => {
  const f = filtersFromSearch(new URL(req.url).searchParams);
  const [list, counts] = await Promise.all([listPosts(f, user), listCounts(f.postType, user)]);
  return { ...list, counts };
});

export const POST = handler("post.create", async ({ req, user, meta }) => {
  const created = await createPost(await readJson(req), user, meta);
  return json({ ...created, message: "Post saved successfully." }, 201);
});
