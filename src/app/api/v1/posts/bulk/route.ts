import { handler, readJson } from "@/modules/cms/services/api";
import { runBulk } from "@/modules/cms/services/bulk";

/** Two-step: without a token → dry run; with the token → apply (per-action permission inside). */
export const POST = handler("post.read", async ({ req, user, meta }) => runBulk(await readJson(req), user, meta));
