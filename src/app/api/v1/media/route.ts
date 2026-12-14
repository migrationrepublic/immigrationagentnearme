import { handler, json } from "@/modules/cms/services/api";
import { listMedia, uploadMedia, MAX_BYTES } from "@/modules/cms/services/media";
import { SeoError } from "@/modules/cms/services/errors";

export const GET = handler("post.read", async ({ req }) => {
  const sp = new URL(req.url).searchParams;
  return listMedia({ q: sp.get("q"), month: sp.get("m"), limit: Number(sp.get("limit")) || 80, offset: Number(sp.get("offset")) || 0 });
});

export const POST = handler("media.upload", async ({ req, user, meta }) => {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES + 1024 * 1024) throw new SeoError(413, "file_too_large", "This file is larger than 15 MB.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new SeoError(400, "invalid_upload", "The upload could not be read. Try again.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new SeoError(422, "validation_error", "Choose a file to upload.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const str = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)) : undefined);
  const item = await uploadMedia({ bytes, name: file.name }, { alt: str("alt_text"), title: str("title"), caption: str("caption") }, user, meta);
  return json({ item }, 201);
});
