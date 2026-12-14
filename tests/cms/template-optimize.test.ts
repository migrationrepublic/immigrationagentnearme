import { describe, it, expect } from "vitest";
import { hideDecorativeSvgs, imageSources, inlineIcons, optimizeImages, optimizeTemplateHtml } from "@/modules/cms/core/template-optimize";
import { buildSchemaGraph, type SchemaContext } from "@/modules/cms/core/schema";
import { DEFAULT_GENERAL_SETTINGS } from "@/modules/cms/core/settings";

/** Template output for Core Web Vitals, accessibility and answer engines. */

describe("icons without an icon font", () => {
  it("turns Font Awesome <i> into inline, decorative SVG and keeps its spacing", () => {
    const out = inlineIcons('<i class="fa-solid fa-angle-right" style="color: var(--red); margin-right: 6px"></i>Step');
    expect(out).toMatch(/^<svg class="tpl-icon" viewBox="0 0 24 24"[^>]*aria-hidden="true" focusable="false" style="color: var\(--red\); margin-right: 6px"><path d="m9 18 6-6-6-6"\/><\/svg>Step$/);
    expect(inlineIcons('<i class="fa-brands fa-tiktok"></i>')).toContain('fill="currentColor"');
    expect(inlineIcons('<i class="fa-solid fa-unknown-thing"></i>x')).toBe("x");
    expect(inlineIcons("<i>emphasis</i>")).toBe("<i>emphasis</i>");
  });

  it("hides unnamed SVGs from screen readers but leaves labelled ones", () => {
    expect(hideDecorativeSvgs('<svg viewbox="0 0 24 24"><path d="M0"/></svg>')).toBe('<svg viewbox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M0"/></svg>');
    expect(hideDecorativeSvgs('<svg aria-label="Phone"></svg>')).toBe('<svg aria-label="Phone"></svg>');
  });
});

describe("images", () => {
  const images = {
    "https://cdn.test/hero.webp": { width: 2560, height: 1440, alt: "Hero alt", variants: [{ url: "https://cdn.test/hero-640w.webp", width: 640 }, { url: "https://cdn.test/hero-1080w.webp", width: 1080 }] },
  };

  it("loads the hero image first, sized and responsive", () => {
    const out = optimizeImages('<img src="https://cdn.test/hero.webp" loading="lazy">', { images, priorityFirst: true, sizes: "100vw" });
    expect(out).not.toContain("loading=");
    expect(out).toContain('fetchpriority="high"');
    expect(out).toContain('width="2560" height="1440"');
    expect(out).toContain('alt="Hero alt"');
    expect(out).toContain('srcset="https://cdn.test/hero-640w.webp 640w, https://cdn.test/hero-1080w.webp 1080w, https://cdn.test/hero.webp 2560w"');
    expect(out).toContain('sizes="100vw"');
  });

  it("lazy-loads every other image and always sets alt (empty = decorative)", () => {
    const out = optimizeImages('<img src="/a.jpg"><img src="/b.jpg" alt="B" loading="eager">', {});
    expect(out).toBe('<img src="/a.jpg" alt="" loading="lazy" decoding="async"><img src="/b.jpg" alt="B" loading="eager" decoding="async">');
  });

  it("never overrides sizes or alt the author set", () => {
    const out = optimizeImages('<img src="https://cdn.test/hero.webp" alt="Mine" width="100" height="50">', { images });
    expect(out).toContain('alt="Mine"');
    expect(out).toContain('width="100" height="50"');
  });

  it("lists image sources for the media lookup", () => {
    expect(imageSources('<img src="/a.jpg"><p><img alt="" src="/b.jpg"></p><img src="/a.jpg">')).toEqual(["/a.jpg", "/b.jpg"]);
  });

  it("runs the whole pass on real template output", () => {
    const out = optimizeTemplateHtml('<div class="pv-section"><i class="fa-solid fa-check"></i><img src="/x.png"></div>', { priorityFirst: true });
    expect(out).toContain('<svg class="tpl-icon"');
    expect(out).toContain('fetchpriority="high"');
  });
});

describe("answer-engine signals in the Article schema", () => {
  const ctx = (extra: Partial<SchemaContext>): SchemaContext => ({
    siteUrl: "https://site.test", settings: DEFAULT_GENERAL_SETTINGS, postType: "visa_subclass", url: "https://site.test/subclass-482/", title: "Subclass 482",
    description: "", headline: "Subclass 482", breadcrumbTitle: "", publishedAt: null, modifiedAt: null, language: "en-AU", wordCount: 100,
    articleType: "Article", keywords: [], categories: [], image: null, authors: [], primaryEntity: null, faq: [], steps: [],
    faqEnabled: true, howtoEnabled: false, disableAuto: false, customJsonLd: null, customMode: "add", ...extra,
  });
  const article = (g: unknown) => ((g as { "@graph": Record<string, unknown>[] })["@graph"]).find((n) => n["@type"] === "Article")!;

  it("adds the answer summary and cited sources when the editor filled them", () => {
    const a = article(buildSchemaGraph(ctx({ answerSummary: " The 482 lets employers sponsor skilled workers. ", references: [{ title: "Home Affairs", url: "https://immi.homeaffairs.gov.au/482", publisher: "Department of Home Affairs", publishedDate: "2026-01-02" }, { title: "bad", url: "javascript:x" }] })));
    expect(a.abstract).toBe("The 482 lets employers sponsor skilled workers.");
    expect(a.citation).toEqual([{ "@type": "CreativeWork", name: "Home Affairs", url: "https://immi.homeaffairs.gov.au/482", publisher: { "@type": "Organization", name: "Department of Home Affairs" }, datePublished: "2026-01-02" }]);
  });

  it("adds nothing when the fields are empty (imported pages keep their exact schema)", () => {
    const a = article(buildSchemaGraph(ctx({})));
    expect(a).not.toHaveProperty("abstract");
    expect(a).not.toHaveProperty("citation");
  });
});
