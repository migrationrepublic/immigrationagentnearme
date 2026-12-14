import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { MAX_EDGE, optimizeImage, sniffImage } from "@/modules/cms/services/media";

/** Uploads are optimized for SEO / Core Web Vitals: resized, metadata stripped, WebP. */

async function photo(width: number, height: number): Promise<Uint8Array> {
  // A noisy "camera photo" with EXIF + GPS, like a phone upload.
  const noise = Buffer.alloc(width * height * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) % 251;
  const buf = await sharp(noise, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 95 })
    .withExif({ IFD0: { Make: "PhoneCo", Model: "X1" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "33/1 52/1 0/1" } })
    .toBuffer();
  return new Uint8Array(buf);
}

describe("upload optimization", () => {
  it("resizes large photos to the max edge, converts to WebP and removes EXIF/GPS", async () => {
    const input = await photo(4000, 3000);
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await optimizeImage(input, sniffImage(input)!);
    expect(out.optimized).toBe(true);
    expect(out.width).toBe(MAX_EDGE);
    expect(out.height).toBe(1920);
    expect(out.bytes.length).toBeLessThan(input.length);
    const meta = await sharp(out.bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(["webp", "jpeg"]).toContain(meta.format);
    expect(out.mime).toBe(meta.format === "webp" ? "image/webp" : "image/jpeg");
  }, 30_000); // a 12-megapixel worst-case (noise) photo

  it("never enlarges small images and keeps PNG transparency", async () => {
    const png = new Uint8Array(
      await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 228, g: 2, b: 41, alpha: 0.5 } } }).png().toBuffer()
    );
    const out = await optimizeImage(png, sniffImage(png)!);
    expect(out.width).toBe(300);
    expect(out.height).toBe(200);
    expect((await sharp(out.bytes).metadata()).hasAlpha).toBe(true);
  });

  it("stores GIFs as they are (they may be animated)", async () => {
    const gif = new Uint8Array(await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).gif().toBuffer());
    const out = await optimizeImage(gif, sniffImage(gif)!);
    expect(out.optimized).toBe(false);
    expect(out.bytes).toBe(gif);
  });

  it("rejects a file that only looks like an image", async () => {
    const fake = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    await expect(optimizeImage(fake, sniffImage(fake)!)).rejects.toMatchObject({ status: 415 });
  });
});
