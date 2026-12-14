import { describe, it, expect } from "vitest";
import { liveKeywords, parseLiveHead } from "@/modules/cms/services/wp-import";

/** Focus keywords read from the live Rank Math schema must equal what Rank Math stores. */

describe("live focus keywords", () => {
  it("decodes the HTML-escaped keywords Rank Math prints (& is stored as &)", () => {
    expect(liveKeywords("Information &amp; Organisation Professionals,Skills Assessment,ANZSCO 224999,australia")).toEqual([
      "Information & Organisation Professionals",
      "Skills Assessment",
      "ANZSCO 224999",
      "australia",
    ]);
    expect(liveKeywords(["a &#8211; b", " c "])).toEqual(["a – b", "c"]);
    expect(liveKeywords(undefined)).toEqual([]);
  });

  it("reads them from the Rank Math Article node in order", () => {
    const html =
      '<html><head><title>x</title><script type="application/ld+json" class="rank-math-schema">' +
      JSON.stringify({ "@graph": [{ "@type": "WebPage" }, { "@type": "Article", keywords: "AIRCONDITIONING &amp; MECHANICAL SERVICES PLUMBER | ANZSCO 334112,australia" }] }) +
      "</script></head><body></body></html>";
    expect(parseLiveHead(html).keywords).toEqual(["AIRCONDITIONING & MECHANICAL SERVICES PLUMBER | ANZSCO 334112", "australia"]);
  });
});
