import "server-only";
import { createHash } from "node:crypto";
import type { MediaItem } from "../core/types";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import type { SeoUser } from "./auth";

/** Media library (spec §7.7): bytes are trusted, not extensions. */

export const BUCKET = "seo-media";
export const MAX_BYTES = 15 * 1024 * 1024;

export interface Sniffed {
  mime: "image/jpeg" | "image/png" | "image/webp" | "image/avif" | "image/gif";
  ext: string;
  width: number | null;
  height: number | null;
}

/** Real type and dimensions from magic bytes (PNG, GIF, JPEG SOF, WebP VP8/VP8L/VP8X, AVIF ispe). */
export function sniffImage(buf: Uint8Array): Sniffed | null {
  const b = buf;
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length < 12) return null;
  if (b[0] === 0x89 && ascii(1, 3) === "PNG") return { mime: "image/png", ext: "png", width: b.length >= 24 ? u32be(16) : null, height: b.length >= 24 ? u32be(20) : null };
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return { mime: "image/gif", ext: "gif", width: u16le(6), height: u16le(8) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = u16be(i + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return { mime: "image/jpeg", ext: "jpg", height: u16be(i + 5), width: u16be(i + 7) };
      }
      i += 2 + len;
    }
    return { mime: "image/jpeg", ext: "jpg", width: null, height: null };
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8 " && b.length >= 30) return { mime: "image/webp", ext: "webp", width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === "VP8L" && b.length >= 25) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { mime: "image/webp", ext: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X" && b.length >= 30) return { mime: "image/webp", ext: "webp", width: u24le(24) + 1, height: u24le(27) + 1 };
    return { mime: "image/webp", ext: "webp", width: null, height: null };
  }
  if (ascii(4, 4) === "ftyp" && /avi[fs]/.test(ascii(8, 4) + ascii(16, 16))) {
    for (let i = 0; i + 16 < b.length && i < 4096; i++) {
      if (b[i] === 0x69 && ascii(i, 4) === "ispe") return { mime: "image/avif", ext: "avif", width: u32be(i + 8), height: u32be(i + 12) };
    }
    return { mime: "image/avif", ext: "avif", width: null, height: null };
  }
  return null;
}

export function sanitizeFilename(name: string): { base: string; ext: string } {
  const clean = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const dot = clean.lastIndexOf(".");
  const base = (dot > 0 ? clean.slice(0, dot) : clean).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "image";
  return { base, ext: dot > 0 ? clean.slice(dot + 1).replace(/[^a-z0-9]/g, "") : "" };
}

export const readableTitle = (filename: string) =>
  sanitizeFilename(filename).base.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

type MediaRow = MediaItem & { checksum_sha256: string | null; storage_path: string };

/** Widths of the smaller copies stored for responsive images (srcset). */
export const VARIANT_WIDTHS = [640, 1080, 1600] as const;

/**
 * Stores WebP copies narrower than the original so phones and tablets download
 * a right-sized image. Never fails the upload: a missing variant only means a
 * bigger download.
 */
async function storeVariants(mediaId: string, path: string, bytes: Uint8Array, width: number | null, mime: string): Promise<void> {
  if (!width || mime === "image/gif") return;
  const widths = VARIANT_WIDTHS.filter((w) => w < width);
  if (!widths.length) return;
  try {
    const { default: sharp } = await import("sharp");
    const storage = db().storage.from(BUCKET);
    const stem = path.replace(/\.[a-z0-9]+$/i, "");
    const rows: Record<string, unknown>[] = [];
    for (const w of widths) {
      const { data, info } = await sharp(bytes).resize({ width: w }).webp({ quality: 78, effort: 4 }).toBuffer({ resolveWithObject: true });
      const vpath = `${stem}-${w}w.webp`;
      const { error } = await storage.upload(vpath, data, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
      if (error) throw error;
      rows.push({ media_id: mediaId, purpose: "responsive", format: "webp", width: info.width, height: info.height, size_bytes: data.length, storage_path: vpath });
    }
    const { error } = await db().from("seo_media_variants").insert(rows);
    if (error) throw error;
  } catch (err) {
    console.error("[cms/media] responsive variants failed:", err);
  }
}

/** Size, alt text and responsive copies for images on a page, keyed by their URL. */
export async function mediaRenderInfo(urls: string[]): Promise<Record<string, { width: number | null; height: number | null; alt: string; variants: { url: string; width: number }[] }>> {
  const list = [...new Set(urls)].filter(Boolean).slice(0, 300);
  if (!list.length) return {};
  // Imported WordPress images are referenced by their original URL (legacy_url).
  const cols = "url, legacy_url, width, height, alt, seo_media_variants(width, storage_path)";
  const [byUrl, byLegacy] = await Promise.all([db().from("seo_media").select(cols).in("url", list), db().from("seo_media").select(cols).in("legacy_url", list)]);
  const error = byUrl.error ?? byLegacy.error;
  const data = [...(byUrl.data ?? []), ...(byLegacy.data ?? [])];
  if (error) {
    console.error("[cms/media] render info failed:", error);
    return {};
  }
  const storage = db().storage.from(BUCKET);
  const out: Record<string, { width: number | null; height: number | null; alt: string; variants: { url: string; width: number }[] }> = {};
  for (const r of data as unknown as { url: string; legacy_url: string | null; width: number | null; height: number | null; alt: string; seo_media_variants: { width: number | null; storage_path: string }[] | null }[]) {
    const key = list.includes(r.url) ? r.url : (r.legacy_url as string);
    out[key] = {
      width: r.width,
      height: r.height,
      alt: r.alt ?? "",
      variants: (r.seo_media_variants ?? []).filter((v) => v.width).map((v) => ({ url: storage.getPublicUrl(v.storage_path).data.publicUrl, width: v.width as number })),
    };
  }
  return out;
}

// ── Automatic optimization on upload (SEO / Core Web Vitals) ────────────────
/** Longest edge kept (enough for full-width retina images; larger only costs bytes). */
export const MAX_EDGE = 2560;
const WEBP_QUALITY = 82;

export interface Optimized {
  bytes: Uint8Array;
  mime: Sniffed["mime"];
  ext: string;
  width: number | null;
  height: number | null;
  originalBytes: number;
  optimized: boolean;
}

/**
 * Auto-rotates (EXIF orientation), strips ALL metadata (EXIF/GPS/camera data:
 * privacy + bytes), downsizes to MAX_EDGE and converts to WebP, keeping the
 * smallest result. GIFs (possibly animated) are stored as-is. If the image
 * cannot be decoded the original is rejected rather than stored half-checked.
 */
export async function optimizeImage(input: Uint8Array, sniff: Sniffed): Promise<Optimized> {
  const keep: Optimized = { bytes: input, mime: sniff.mime, ext: sniff.ext, width: sniff.width, height: sniff.height, originalBytes: input.length, optimized: false };
  if (sniff.mime === "image/gif") return keep;
  const { default: sharp } = await import("sharp");
  const base = () =>
    sharp(input, { limitInputPixels: 100_000_000, failOn: "error" })
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true });
  let meta: { width?: number; height?: number };
  try {
    meta = await sharp(input, { limitInputPixels: 100_000_000 }).metadata();
  } catch {
    throw new SeoError(415, "unsupported_media", "This image could not be read. Try exporting it again as JPEG, PNG or WebP.");
  }
  const needsResize = Math.max(meta.width ?? 0, meta.height ?? 0) > MAX_EDGE;
  // AVIF is already small: re-encode only when it must shrink.
  if (sniff.mime === "image/avif" && !needsResize) return keep;

  // Candidates: WebP always; the original format re-encoded (metadata stripped) as a fallback.
  const candidates: { data: Buffer; info: { width: number; height: number }; mime: Sniffed["mime"]; ext: string }[] = [];
  const webp = await base().webp({ quality: WEBP_QUALITY, alphaQuality: 90, effort: 4, smartSubsample: true }).toBuffer({ resolveWithObject: true });
  candidates.push({ ...webp, mime: "image/webp", ext: "webp" });
  if (sniff.mime === "image/avif") {
    const avif = await base().avif({ quality: 55 }).toBuffer({ resolveWithObject: true });
    candidates.push({ ...avif, mime: "image/avif", ext: "avif" });
  } else if (webp.data.length > input.length * 0.9) {
    // WebP nearly always wins; the slower second encode only runs when it saved less than 10 %.
    if (sniff.mime === "image/jpeg") {
      const jpg = await base().jpeg({ quality: WEBP_QUALITY, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      candidates.push({ ...jpg, mime: "image/jpeg", ext: "jpg" });
    } else if (sniff.mime === "image/png") {
      const png = await base().png({ compressionLevel: 9, palette: true, quality: 90 }).toBuffer({ resolveWithObject: true });
      candidates.push({ ...png, mime: "image/png", ext: "png" });
    }
  }
  const best = candidates.reduce((a, b) => (b.data.length < a.data.length ? b : a));
  return {
    bytes: new Uint8Array(best.data),
    mime: best.mime,
    ext: best.ext,
    width: best.info.width,
    height: best.info.height,
    originalBytes: input.length,
    optimized: true,
  };
}

export async function uploadMedia(
  file: { bytes: Uint8Array; name: string },
  fields: { alt?: string; title?: string; caption?: string },
  actor: SeoUser,
  meta?: RequestMeta,
  opts: { allowGif?: boolean; legacyUrl?: string; wpId?: number; optimize?: boolean; /** Exact storage path (WordPress import keeps wp-content/uploads/…). */ storagePath?: string } = {}
): Promise<MediaItem & { optimization?: { originalBytes: number; savedBytes: number } }> {
  if (file.bytes.length > MAX_BYTES) throw new SeoError(413, "file_too_large", "This file is larger than 15 MB.");
  const sniff = sniffImage(file.bytes);
  if (!sniff || (sniff.mime === "image/gif" && !opts.allowGif)) throw new SeoError(415, "unsupported_media", "Only JPEG, PNG, WebP and AVIF images can be uploaded.");
  const checksum = createHash("sha256").update(file.bytes).digest("hex");
  const existing = (await db().from("seo_media").select("*").eq("checksum_sha256", checksum).limit(1)).data as MediaRow[] | null;
  if (existing?.length) return existing[0];

  const now = new Date();
  const folder = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  // Optimized by default; the WordPress importer may keep exact originals.
  const out = opts.optimize === false
    ? { bytes: file.bytes, mime: sniff.mime, ext: sniff.ext, width: sniff.width, height: sniff.height, originalBytes: file.bytes.length, optimized: false }
    : await optimizeImage(file.bytes, sniff);
  const { base } = sanitizeFilename(file.name);
  let path = opts.storagePath ?? `${folder}/${base}.${out.ext}`;
  for (let n = 2; n < 200 && !opts.storagePath; n++) {
    const taken = (await db().from("seo_media").select("id").eq("storage_path", path).limit(1)).data as unknown[] | null;
    if (!taken?.length) break;
    path = `${folder}/${base}-${n}.${out.ext}`;
  }
  const storage = db().storage.from(BUCKET);
  // An exact (imported) path is re-uploadable, so an interrupted import can simply run again.
  const { error: upErr } = await storage.upload(path, out.bytes, { contentType: out.mime, cacheControl: "31536000", upsert: !!opts.storagePath });
  if (upErr) {
    console.error("[cms/media] upload failed:", upErr);
    throw new SeoError(500, "upload_failed", "We couldn't store the file. Please try again.");
  }
  const url = storage.getPublicUrl(path).data.publicUrl;
  const row = {
    filename: path.split("/").pop()!,
    storage_path: path,
    url,
    mime_type: out.mime,
    width: out.width,
    height: out.height,
    size_bytes: out.bytes.length,
    checksum_sha256: checksum, // of the ORIGINAL upload, so re-uploading the same file is detected
    title: (fields.title ?? "").slice(0, 300) || readableTitle(file.name),
    alt: (fields.alt ?? "").slice(0, 500),
    caption: (fields.caption ?? "").slice(0, 1000),
    uploaded_by: actor.id,
    ...(opts.legacyUrl ? { legacy_url: opts.legacyUrl } : {}),
    ...(opts.wpId ? { wp_id: opts.wpId } : {}),
  };
  const inserted = await db().from("seo_media").insert(row).select("*").single();
  if (inserted.error) {
    await storage.remove([path]); // no orphaned file without a library row
    must(inserted, "save the media");
  }
  const saved = inserted.data as MediaRow;
  await storeVariants(saved.id, path, out.bytes, out.width, out.mime);
  await logAudit({
    actorId: actor.id,
    actorRole: actor.roles.join(","),
    action: "media.upload",
    entityType: "media",
    entityId: saved.id,
    afterState: { filename: row.filename, size: row.size_bytes, mime: row.mime_type, originalSize: out.originalBytes },
    meta,
  });
  return out.optimized ? { ...saved, optimization: { originalBytes: out.originalBytes, savedBytes: Math.max(0, out.originalBytes - out.bytes.length) } } : saved;
}

async function usageFor(ids: string[]): Promise<Map<string, { id: string; title: string }[]>> {
  const map = new Map<string, { id: string; title: string }[]>();
  if (!ids.length) return map;
  const rows = ((await db().from("seo_media_usage").select("media_id, entity_id, entity_type").in("media_id", ids)).data ?? []) as { media_id: string; entity_id: string; entity_type: string }[];
  const postIds = [...new Set(rows.filter((r) => r.entity_type === "post").map((r) => r.entity_id))];
  const titles = new Map(
    (((postIds.length ? (await db().from("seo_posts").select("id, title").in("id", postIds)).data : []) ?? []) as { id: string; title: string }[]).map((p) => [p.id, p.title])
  );
  for (const r of rows) {
    const list = map.get(r.media_id) ?? [];
    if (!list.some((x) => x.id === r.entity_id)) list.push({ id: r.entity_id, title: titles.get(r.entity_id) ?? "(untitled)" });
    map.set(r.media_id, list);
  }
  return map;
}

export async function listMedia(opts: { q?: string | null; month?: string | null; limit?: number; offset?: number }) {
  const limit = Math.min(Math.max(opts.limit ?? 80, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  let q = db().from("seo_media").select("id, filename, url, mime_type, width, height, size_bytes, title, alt, caption, description, created_at", { count: "exact" }).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
  const term = (opts.q ?? "").trim().replace(/[%_,()\\]/g, " ");
  if (term) q = q.or(`filename.ilike.%${term}%,alt.ilike.%${term}%,title.ilike.%${term}%`);
  if (opts.month && /^\d{4}-\d{2}$/.test(opts.month)) {
    const [y, m] = opts.month.split("-").map(Number);
    q = q.gte("created_at", new Date(Date.UTC(y, m - 1, 1)).toISOString()).lt("created_at", new Date(Date.UTC(y, m, 1)).toISOString());
  }
  const { data, count, error } = await q;
  if (error) {
    if (error.code === "PGRST103") return { items: [], total: count ?? 0, months: [] };
    must({ data: null, error }, "load the media library");
  }
  const items = (data ?? []) as MediaItem[];
  const usage = await usageFor(items.map((i) => i.id));
  const monthsRows = ((await db().from("seo_media").select("created_at").order("created_at", { ascending: false }).limit(5000)).data ?? []) as { created_at: string }[];
  const months = [...new Set(monthsRows.map((r) => r.created_at.slice(0, 7)))];
  return { items: items.map((i) => ({ ...i, usedIn: usage.get(i.id) ?? [] })), total: count ?? 0, months };
}

export async function getMedia(id: string): Promise<MediaItem> {
  const row = mustFind(await db().from("seo_media").select("*").eq("id", id).maybeSingle(), "load the media", "media item") as MediaItem;
  return { ...row, usedIn: (await usageFor([id])).get(id) ?? [] };
}

export async function updateMedia(id: string, input: Record<string, unknown>, actor: SeoUser, meta?: RequestMeta): Promise<MediaItem> {
  const before = await getMedia(id);
  const patch: Record<string, string> = {};
  for (const [k, max] of [["alt", 500], ["title", 300], ["caption", 1000], ["description", 5000], ["credit", 300], ["license", 300]] as const) {
    if (typeof input[k] === "string") patch[k] = (input[k] as string).slice(0, max);
  }
  const saved = must(await db().from("seo_media").update(patch).eq("id", id).select("*").single(), "save the media details") as MediaItem;
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "media.update", entityType: "media", entityId: id, beforeState: Object.fromEntries(Object.keys(patch).map((k) => [k, (before as unknown as Record<string, unknown>)[k]])), afterState: patch, meta });
  return { ...saved, usedIn: before.usedIn };
}

export async function deleteMedia(id: string, actor: SeoUser, meta?: RequestMeta): Promise<void> {
  const item = (await getMedia(id)) as MediaRow;
  if (item.usedIn?.length) {
    throw new SeoError(409, "media_in_use", `This image is used in: ${item.usedIn.map((u) => u.title).join(", ")}. Remove it there first.`);
  }
  const full = mustFind(await db().from("seo_media").select("storage_path").eq("id", id).maybeSingle(), "load the media", "media item") as { storage_path: string };
  const variants = ((await db().from("seo_media_variants").select("storage_path").eq("media_id", id)).data ?? []) as { storage_path: string }[];
  // Row first, then the files: a failure can leave unused files, never a library entry with a missing file.
  must(await db().from("seo_media").delete().eq("id", id), "delete the media");
  const { error } = await db().storage.from(BUCKET).remove([full.storage_path, ...variants.map((v) => v.storage_path)]);
  if (error) console.error("[cms/media] storage remove failed:", error);
  await logAudit({ actorId: actor.id, actorRole: actor.roles.join(","), action: "media.delete", entityType: "media", entityId: id, beforeState: { filename: item.filename, url: item.url }, meta });
}
