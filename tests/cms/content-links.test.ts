import { describe, expect, it } from "vitest";
import { inAppPath } from "@/components/website/cms-templates/content-links";

const HERE = "https://site.test/core-skills-occupation-list-csol/";
const go = (href: string, extra = {}) => inAppPath({ href, ...extra }, HERE);

describe("links inside CMS content", () => {
  it("opens internal pages in-app with their exact path", () => {
    expect(go("https://site.test/chief-executive-or-managing-director--482-186-visa/")).toBe("/chief-executive-or-managing-director--482-186-visa/");
    expect(go("/subclass-482-visa-australia/?a=1#fees")).toBe("/subclass-482-visa-australia/?a=1#fees");
    expect(go("/contact/", { target: "_self" })).toBe("/contact/");
  });

  it("leaves new-tab links and downloads to the browser", () => {
    expect(go("/contact/", { target: "_blank" })).toBeNull();
    expect(go("/contact/", { download: true })).toBeNull();
  });

  it("leaves other sites and non-web links to the browser", () => {
    expect(go("https://immi.homeaffairs.gov.au/")).toBeNull();
    expect(go("http://site.test/contact/")).toBeNull();
    expect(go("mailto:info@site.test")).toBeNull();
    expect(go("tel:+61400000000")).toBeNull();
    expect(go("javascript:void(0)")).toBeNull();
  });

  it("leaves files and non-website routes to the browser", () => {
    for (const p of ["/guide.pdf", "/successstories/story4.html", "/wp-content/uploads/a.webp", "/wp-admin/", "/api/v1/x", "/admin", "/seo-admin/posts", "/sign/abc"]) expect(go(p)).toBeNull();
    expect(go("/administration-manager-visa/")).toBe("/administration-manager-visa/");
  });

  it("leaves jump links on the same page to the browser, but not another page's", () => {
    expect(go("#top")).toBeNull();
    expect(go(`${HERE}#managers`)).toBeNull();
    expect(go("/subclass-189-visa/#points")).toBe("/subclass-189-visa/#points");
  });
});
