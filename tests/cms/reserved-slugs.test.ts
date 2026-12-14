import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { RESERVED_SLUGS } from "@/config/site";
import { getAllSlugs } from "@/modules/cms/legacy/get-content";

/**
 * CMS posts live at the root (/{slug}/), next to hard-coded pages. A post must
 * never take the URL of an existing page, or one of them disappears from Google.
 */
describe("reserved slugs", () => {
  it("reserve every hard-coded city page", () => {
    for (const slug of getAllSlugs()) expect(RESERVED_SLUGS.has(slug), `city page "${slug}" is not reserved`).toBe(true);
  });

  it("reserve every top-level website route", () => {
    const routes = readdirSync(join(process.cwd(), "src/app/(website)"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("[") && !d.name.startsWith("(") && !d.name.startsWith("_"))
      .map((d) => d.name);
    expect(routes.length).toBeGreaterThan(3);
    for (const r of routes) expect(RESERVED_SLUGS.has(r), `route "/${r}" is not reserved`).toBe(true);
  });
});
