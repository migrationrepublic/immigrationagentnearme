import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { MAIN_NAV, type NavItem } from "@/config/navigation";

/** The main menu is the WordPress menu: every link must reach a page this site serves. */
const flat = (items: NavItem[]): NavItem[] => items.flatMap((i) => [i, ...flat(i.children ?? [])]);
const wordpress = new Set<string>();
for (const [file, key] of [["blog-baseline.json", "posts"], ["pages-baseline.json", "pages"]] as const) {
  const f = join(process.cwd(), "migration/wordpress", file);
  if (existsSync(f)) for (const b of JSON.parse(readFileSync(f, "utf8"))[key] as { path: string }[]) wordpress.add(b.path);
}

describe("main navigation", () => {
  it("has the WordPress top level, in order", () => {
    expect(MAIN_NAV.map((i) => i.label)).toEqual(["Visas", "Skilled Occupation", "Appeal & Review", "Tools", "Insights", "Contact Us"]);
  });

  it("links are site-relative and reach a WordPress URL or an app route", () => {
    const links = flat(MAIN_NAV).filter((i) => i.href).map((i) => i.href!);
    expect(links.length).toBeGreaterThan(70);
    for (const href of links) {
      expect(href.startsWith("/"), href).toBe(true);
      const appRoute = existsSync(join(process.cwd(), "src/app/(website)", href.replace(/\/$/, ""), "page.tsx"));
      expect(appRoute || wordpress.size === 0 || wordpress.has(href), href).toBe(true);
    }
  });
});
