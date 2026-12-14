import { handler, readJson } from "@/modules/cms/services/api";
import { getAutosave, saveAutosave } from "@/modules/cms/services/posts";
type P = { id: string };

export const GET = handler<P>("post.edit", async ({ user, params }) => ({ autosave: await getAutosave(params.id, user) }));
export const POST = handler<P>("post.edit", async ({ req, user, params }) => saveAutosave(params.id, await readJson(req), user));
