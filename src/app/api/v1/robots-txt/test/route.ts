import { handler, readJson } from "@/modules/cms/services/api";
import { testRobots } from "@/modules/cms/core/robots-rules";

export const POST = handler("seo.reports", async ({ req }) => {
  const b = await readJson<{ path?: string; userAgent?: string; content?: string }>(req);
  const path = (b.path ?? "/").trim() || "/";
  return testRobots(b.content ?? "", path.startsWith("/") ? path : `/${path}`, b.userAgent || "*");
});
