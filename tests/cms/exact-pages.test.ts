import { describe, it, expect } from "vitest";
import { scopeCss, defaultCssUrlAllow } from "@/modules/cms/core/css-scope";
import { pageStyle, renderExact } from "@/modules/cms/core/templates";
import { sanitizeStyle } from "@/modules/cms/core/sanitizer";
import type { Block } from "@/modules/cms/core/types";

/** Imported WordPress pages ("exact" mode): own scoped CSS, verbatim content, original order. */

describe("page CSS scoping", () => {
  const allow = defaultCssUrlAllow(["https://migrationrepublic.com.au"]);

  it("scopes every rule to the page and maps :root/html/body to the wrapper", () => {
    const css = scopeCss(":root{--red:#c00} body{margin:0} .pv-h2,h3{color:red} @media (max-width:600px){.pv-wrap{padding:0}} @keyframes spin{from{opacity:0}to{opacity:1}}", ".tpl-exact", allow);
    expect(css).toContain(".tpl-exact{--red:#c00}");
    expect(css).toContain(".tpl-exact{margin:0}");
    expect(css).toContain(".tpl-exact .pv-h2,.tpl-exact h3{color:red}");
    expect(css).toContain("@media (max-width:600px){.tpl-exact .pv-wrap{padding:0}}");
    expect(css).toContain("@keyframes spin{from{opacity:0}to{opacity:1}}");
  });

  it("drops @import, outside url()s, expressions and anything that could close <style>", () => {
    const css = scopeCss(
      "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700');.a{background:url(https://evil.test/x.png);color:red}.b{background:url(https://migrationrepublic.com.au/wp-content/uploads/a.png)}.c{width:expression(alert(1))}.d{color:blue}</style><script>alert(1)</script>",
      ".tpl-exact",
      allow
    );
    expect(css).not.toMatch(/@import|evil\.test|expression|<|script/i);
    expect(css).toContain(".tpl-exact .a{color:red}");
    expect(css).toContain("url(https://migrationrepublic.com.au/wp-content/uploads/a.png)");
    expect(css).toContain(".tpl-exact .d{color:blue}");
  });
});

describe("exact rendering", () => {
  const blocks: Block[] = [
    { type: "page_style", data: { css: ".tpl-exact .x{color:red}</style>" } },
    { type: "section", data: { html: "<p>&gt; before the hero</p>" } },
    { type: "hero", data: { html: '<div class="pv-section"><h1 class="pv-h1">Live H1</h1></div>' } },
    { type: "section", data: { html: '<div class="pv-section"><h2 class="pv-h2">Next</h2></div>' } },
  ];

  it("keeps the original order and the live H1, and adds nothing", () => {
    const html = renderExact(blocks);
    expect(html.indexOf("before the hero")).toBeLessThan(html.indexOf("Live H1"));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toContain("pv-hero-default");
  });

  it("renders a page without an H1 without inventing one", () => {
    expect(renderExact([{ type: "section", data: { html: "<p>No heading here</p>" } }])).not.toContain("<h1");
  });

  it("serves the page CSS without a way to close <style>", () => {
    expect(pageStyle(blocks)).toBe(".tpl-exact .x{color:red}/style>");
    expect(pageStyle([])).toBeNull();
  });
});

describe("inline styles on imported pages", () => {
  it("allows layout properties but never page-covering overlays", () => {
    expect(sanitizeStyle("position: relative; top: 4px; transform: rotate(2deg)")).toBe("position: relative; top: 4px; transform: rotate(2deg)");
    expect(sanitizeStyle("position: fixed; inset: 0; z-index: 9999")).toBe("inset: 0; z-index: 9999");
    expect(sanitizeStyle("position: sticky")).toBe("");
  });
});
