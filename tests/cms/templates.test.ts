import { describe, it, expect } from "vitest";
import { sanitizeHtml, sanitizeStyle } from "@/modules/cms/core/sanitizer";
import { renderBlocksToHtml, faqItems } from "@/modules/cms/core/blocks";
import { designFor, heroH1Text, renderHero } from "@/modules/cms/core/templates";
import type { Block } from "@/modules/cms/core/types";

/** Template designs: fixed design per type, design-mode sanitizer, one H1, design FAQ. */

describe("design per content type (no template picker)", () => {
  it("maps the four designed types and leaves blog posts alone", () => {
    expect(designFor("visa_subclass")).toBe("pv");
    expect(designFor("occupation")).toBe("pv");
    expect(designFor("visa_solution")).toBe("story");
    expect(designFor("success_story")).toBe("story");
    expect(designFor("post")).toBeNull();
    expect(designFor("page")).toBeNull();
  });
});

describe("sanitizer design mode", () => {
  it("keeps SVG icons, allowlisted inline styles and <i> icons", () => {
    const out = sanitizeHtml(
      '<div class="pv-alert" style="margin-bottom: 8px; color: var(--red)"><svg viewBox="0 0 24 24" fill="none"><path d="M10 13a5 5 0 007.54.54" /><path d="M14 11z"/></svg><i class="fa-solid fa-angle-right"></i>x</div>',
      { design: true }
    );
    expect(out).toContain('style="margin-bottom: 8px; color: var(--red)"');
    expect(out).toContain('<svg viewbox="0 0 24 24" fill="none">');
    expect(out).toContain('<path d="M10 13a5 5 0 007.54.54"/><path d="M14 11z"/></svg>');
    expect(out).toContain('<i class="fa-solid fa-angle-right"></i>');
  });

  it("still removes anything dangerous", () => {
    const evil = sanitizeHtml(
      '<svg onload="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">x</a><path d="M0" fill="url(https://evil.test/x)" /></svg>' +
        '<p style="background: url(javascript:alert(1)); color: red; behavior: url(x.htc); width: expression(alert(1))" onclick="x()">t</p><iframe src="https://evil.test"></iframe>',
      { design: true }
    );
    expect(evil).not.toMatch(/onload|onclick|<script|javascript:|evil\.test|expression|behavior|iframe/i);
    expect(evil).toContain('<p style="color: red">t</p>');
    expect(sanitizeStyle("position: fixed; top: 0; color: blue")).toBe("top: 0; color: blue"); // fixed overlays are refused; a lone offset is harmless
  });

  it("keeps a gradient reference inside the same SVG", () => {
    expect(sanitizeHtml('<svg><rect fill="url(#ig-grad)" /></svg>', { design: true })).toContain('fill="url(#ig-grad)"');
  });

  it("is off by default: blog content keeps the strict rules", () => {
    expect(sanitizeHtml('<p style="color:red">x</p><svg><path d="M0"/></svg><h1>T</h1>')).toBe('<p>x</p><h2>T</h2>');
  });
});

const pvBlocks: Block[] = [
  { type: "hero", data: { html: '<div class="pv-section"><h1 class="pv-h1">Subclass 482 <span>Skills in Demand</span> Visa</h1><div class="pv-underline"></div></div>' } },
  { type: "section", data: { html: '<div class="pv-section"><h2 class="pv-h2">What Is the <span>482</span>?</h2><p class="pv-p">Text</p></div>' } },
  { type: "paragraph", data: { text: "An ordinary paragraph." } },
  { type: "faq", data: { label: "Common Questions", heading: "Frequently Asked <span>Questions</span>", items: [{ question: "What replaced the TSS?", answer: "The SID visa." }] } },
];

describe("design rendering", () => {
  it("renders sections as-is, wraps ordinary blocks and uses the design FAQ markup", () => {
    const { html, headings } = renderBlocksToHtml(pvBlocks, { design: "pv" });
    expect(html).not.toContain("<h1");
    expect(html).toContain('<h2 id="what-is-the-482" class="pv-h2">What Is the <span>482</span>?</h2><p class="pv-p">Text</p>');
    expect(html).toContain('<div class="pv-section pv-prose"><p>An ordinary paragraph.</p></div>');
    expect(html).toContain('<p class="pv-label">Common Questions</p><h2 class="pv-h2" id="frequently-asked-questions">Frequently Asked <span>Questions</span></h2>');
    expect(html).toContain('<div class="pv-faq-q-icon" aria-hidden="true">Q</div><h3 class="pv-faq-q-text" id="what-replaced-the-tss">What replaced the TSS?</h3>');
    expect(headings.map((h) => h.text)).toEqual(["What Is the 482?", "Frequently Asked Questions", "What replaced the TSS?"]);
    expect(faqItems(pvBlocks)).toEqual([{ question: "What replaced the TSS?", answer: "The SID visa." }]);
  });

  it("scores the same content without a design (no H1 in the body)", () => {
    const { html } = renderBlocksToHtml(pvBlocks);
    expect(html).not.toContain("<h1");
    expect(html).toContain("What Is the <span>482</span>?");
  });

  it("counts the hero's intro text (not its H1) in the analysed body", () => {
    const blocks: Block[] = [
      { type: "hero", data: { html: '<div class="pv-section"><h1 class="pv-h1">Subclass 482 Visa</h1><p class="pv-p">The 482 visa lets employers sponsor skilled workers.</p></div>' } },
    ];
    const analysed = renderBlocksToHtml(blocks);
    expect(analysed.html).not.toContain("<h1");
    expect(analysed.html).not.toContain("<h2>Subclass 482 Visa");
    expect(analysed.html).toContain("The 482 visa lets employers sponsor skilled workers.");
    expect(analysed.wordCount).toBe(8);
    expect(renderBlocksToHtml(blocks, { design: "pv" }).html).toBe(""); // the template renders it
  });
});

describe("hero and the single H1", () => {
  it("keeps the hero's H1 with its markup", () => {
    const hero = renderHero(pvBlocks, "pv", "ignored");
    expect(hero.match(/<h1/g)).toHaveLength(1);
    expect(hero).toContain('<h1 class="pv-h1">Subclass 482 <span>Skills in Demand</span> Visa</h1>');
    expect(heroH1Text(String(pvBlocks[0].data.html))).toBe("Subclass 482 Skills in Demand Visa");
  });

  it("falls back to the title, adds a missing H1 and demotes extra ones", () => {
    expect(renderHero([], "story", "A <b>title</b>")).toBe('<section class="hero"><div class="wrap"><h1>A &lt;b&gt;title&lt;/b&gt;</h1></div></section>');
    const two = renderHero([{ type: "hero", data: { html: "<header class=\"hero\"><h1>One</h1><h1>Two</h1></header>" } }], "story", "x");
    expect(two.match(/<h1/g)).toHaveLength(1);
    expect(two).toContain("<h2>Two</h2>");
    const none = renderHero([{ type: "hero", data: { html: '<div class="pv-section"><p>Intro</p></div>' } }], "pv", "My Title");
    expect(none.startsWith('<h1 class="pv-h1">My Title</h1>')).toBe(true);
  });
});
