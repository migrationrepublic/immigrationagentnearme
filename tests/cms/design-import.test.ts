// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { importDesignHtml } from "@/components/seo-admin/design-import";
import { renderBlocksToHtml, faqItems } from "@/modules/cms/core/blocks";
import { renderHero } from "@/modules/cms/core/templates";

/** "Paste HTML" against the real design files at the repository root. */
// (import.meta.url is not a file: URL under happy-dom; tests run from the repo root)
const file = (name: string) => readFileSync(join(process.cwd(), name), "utf8");

describe("Paste HTML → blocks", () => {
  it("converts subclass.html: hero, sections, FAQ; strips CSS and schema scripts", () => {
    const r = importDesignHtml(file("subclass.html"), "pv");
    const types = r.blocks.map((b) => b.type);
    expect(types[0]).toBe("hero");
    expect(types.filter((t) => t === "hero")).toHaveLength(1);
    expect(types.filter((t) => t === "faq")).toHaveLength(1);
    expect(types.filter((t) => t === "section").length).toBeGreaterThanOrEqual(15);
    expect(r.h1.length).toBeGreaterThan(10);
    expect(faqItems(r.blocks).length).toBe(9);
    expect(r.notes.join(" ")).toMatch(/schema script/);

    const body = renderBlocksToHtml(r.blocks, { design: "pv" }).html;
    expect(body).not.toMatch(/<style|<script|<h1/i);
    expect(body).toContain('class="pv-stream-card');
    expect(body).toContain("<svg");
    expect(renderHero(r.blocks, "pv", "x").match(/<h1/g)).toHaveLength(1);
  });

  it("converts occupation.html with the same design", () => {
    const r = importDesignHtml(file("occupation.html"), "pv");
    expect(r.detected).toBe("pv");
    expect(r.blocks.filter((b) => b.type === "hero")).toHaveLength(1);
    expect(faqItems(r.blocks).length).toBe(8);
  });

  it("converts visasolution.html and successstorie.html (story design)", () => {
    const v = importDesignHtml(file("visasolution.html"), "story");
    expect(v.detected).toBe("story");
    expect(v.blocks[0].type).toBe("hero");
    expect(v.blocks.filter((b) => b.type === "section").length).toBeGreaterThanOrEqual(4);
    expect(v.pageTitle).toMatch(/Labour Market Testing/);

    const s = importDesignHtml(file("successstorie.html"), "story");
    expect(s.blocks[0].type).toBe("hero");
    expect(s.notes.join(" ")).toMatch(/contact bar/);
    // story sections lose their own .wrap (the template provides it)
    expect(s.blocks.filter((b) => b.type === "section").every((b) => !String(b.data.html).includes('class="wrap"'))).toBe(true);
    expect(s.metaDescription).toMatch(/Standard Business Sponsorship/);
  });

  it("warns when the HTML belongs to the other design", () => {
    const r = importDesignHtml(file("visasolution.html"), "pv");
    expect(r.notes.join(" ")).toMatch(/other design/);
  });
});
