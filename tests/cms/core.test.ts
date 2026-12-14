import { describe, it, expect } from "vitest";
import {
  ROLE_PERMISSIONS, ROLES, PERMISSIONS, permissionsForRoles, canEditPost, isAdminRoleUser, can, ROLE_HELP,
  type Role,
} from "@/modules/cms/core/permissions";
import { slugify, avoidReserved, uniqueSlug, isValidSlug } from "@/modules/cms/core/slug";
import {
  normalizeSettings, validateSettings, expandTemplate, effectiveTitle, effectiveDescription,
  DEFAULT_GENERAL_SETTINGS, type GeneralSettings,
} from "@/modules/cms/core/settings";
import { postPath, postUrl, SITE_URL, absoluteUrl, categoryPath } from "@/config/site";

const user = (roles: Role[], id = "u1") => ({ id, roles, permissions: permissionsForRoles(roles) });

describe("permission matrix (spec §3.4)", () => {
  // Every ✓ in the spec table, transcribed independently of permissions.ts.
  const SPEC: Record<string, Role[]> = {
    "post.create": ["super_admin", "admin", "seo_manager", "editor", "author"],
    "post.edit": ["super_admin", "admin", "seo_manager", "editor", "author"],
    "post.edit_any": ["super_admin", "admin", "seo_manager", "editor"],
    "post.publish": ["super_admin", "admin", "seo_manager", "editor"],
    "post.delete": ["super_admin", "admin", "editor"],
    "post.delete_permanent": ["super_admin", "admin"],
    "seo.edit": ["super_admin", "admin", "seo_manager", "editor", "author"],
    "seo.edit_advanced": ["super_admin", "admin", "seo_manager"],
    "seo.reports": ["super_admin", "admin", "seo_manager", "editor"],
    "robots.edit": ["super_admin", "seo_manager"],
    "redirects.edit": ["super_admin", "admin", "seo_manager"],
    "sitemaps.manage": ["super_admin", "admin", "seo_manager"],
    "indexing.submit": ["super_admin", "admin", "seo_manager", "editor"],
    "gsc.connect": ["super_admin"],
    "schema.edit": ["super_admin", "admin", "seo_manager", "editor"],
    "schema.edit_custom": ["super_admin", "admin", "seo_manager"],
    "taxonomy.manage": ["super_admin", "admin", "seo_manager", "editor"],
    "authors.manage": ["super_admin", "admin", "seo_manager"],
    "media.upload": ["super_admin", "admin", "seo_manager", "editor", "author"],
    "media.edit": ["super_admin", "admin", "seo_manager", "editor"],
    "media.delete": ["super_admin", "admin", "editor"],
    "settings.seo_global": ["super_admin", "admin", "seo_manager"],
    "settings.permalinks": ["super_admin"],
    "users.manage": ["super_admin", "admin"],
    "audit.read": ["super_admin", "admin", "seo_manager"],
  };

  it.each(Object.entries(SPEC))("%s is granted to exactly the spec's roles", (perm, roles) => {
    for (const role of ROLES) {
      expect(ROLE_PERMISSIONS[role].includes(perm as never), `${role} → ${perm}`).toBe(roles.includes(role));
    }
  });

  it("grants post.read to every signed-in role", () => {
    for (const role of ROLES) expect(ROLE_PERMISSIONS[role]).toContain("post.read");
  });

  it("covers every permission (spec table + post.read)", () => {
    expect([...PERMISSIONS].sort()).toEqual([...Object.keys(SPEC), "post.read"].sort());
  });

  it("unions permissions across roles", () => {
    const perms = permissionsForRoles(["author", "seo_manager"]);
    expect(perms).toContain("robots.edit");
    expect(perms).toContain("post.create");
    expect(perms).not.toContain("gsc.connect");
  });

  it("has help text for every role", () => {
    for (const role of ROLES) expect(ROLE_HELP[role]).toBeTruthy();
  });

  it("treats only super_admin, admin and seo_manager as admin roles", () => {
    expect(isAdminRoleUser(user(["seo_manager"]))).toBe(true);
    expect(isAdminRoleUser(user(["editor"]))).toBe(false);
    expect(can(null, "post.read")).toBe(false);
  });
});

describe("canEditPost object rule", () => {
  it("lets post.edit_any edit any post in any status", () => {
    expect(canEditPost(user(["editor"]), { created_by: "someone-else", status: "published" })).toBe(true);
  });

  it("lets an author edit only their own draft or pending post", () => {
    const author = user(["author"], "me");
    expect(canEditPost(author, { created_by: "me", status: "draft" })).toBe(true);
    expect(canEditPost(author, { created_by: "me", status: "pending_review" })).toBe(true);
    expect(canEditPost(author, { created_by: "me", status: "published" })).toBe(false);
    expect(canEditPost(author, { created_by: "other", status: "draft" })).toBe(false);
    expect(canEditPost(null, { created_by: "me", status: "draft" })).toBe(false);
  });
});

describe("slugs", () => {
  it.each([
    ["Subclass 189 Visa – Skilled Independent!", "subclass-189-visa-skilled-independent"],
    ["  Partner   Visa  2026 ", "partner-visa-2026"],
    ["Café & Résumé", "cafe-resume"],
    ["Walter's Story", "walters-story"],
    ["a---b", "a-b"],
    ["***", ""],
  ])("slugify(%j) = %j", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it("caps length, cutting on a hyphen", () => {
    const s = slugify("word ".repeat(60));
    expect(s.length).toBeLessThanOrEqual(150);
    expect(s.endsWith("-")).toBe(false);
    expect(isValidSlug(s)).toBe(true);
  });

  it("appends -post to reserved slugs, including this site's root routes", () => {
    for (const r of ["feed", "page", "author", "category", "tag", "admin", "tools", "blog", "seo-admin", "wp-admin"]) {
      expect(avoidReserved(r)).toBe(`${r}-post`);
    }
    expect(avoidReserved("subclass-189-visa")).toBe("subclass-189-visa");
  });

  it("finds the first free -2, -3 … suffix", async () => {
    const taken = new Set(["visa", "visa-2"]);
    await expect(uniqueSlug("visa", async (c) => taken.has(c))).resolves.toBe("visa-3");
    await expect(uniqueSlug("free", async (c) => taken.has(c))).resolves.toBe("free");
    await expect(uniqueSlug("", async () => false)).resolves.toBe("untitled");
  });
});

describe("site permalinks (Migration Republic baseline)", () => {
  it("serves posts at /{slug}/ with a trailing slash", () => {
    expect(postPath({ slug: "subclass-189-visa" })).toBe("/subclass-189-visa/");
    expect(postUrl({ slug: "subclass-189-visa" })).toBe(`${SITE_URL}/subclass-189-visa/`);
  });

  it("keeps an imported legacy path exactly", () => {
    expect(postPath({ slug: "x", legacy_path: "/visa-subclass-491-australia/" })).toBe("/visa-subclass-491-australia/");
  });

  it("builds WordPress-style archive and absolute URLs", () => {
    expect(categoryPath("parent-visa")).toBe("/category/parent-visa/");
    expect(absoluteUrl("/images/logo.png")).toBe(`${SITE_URL}/images/logo.png`);
    expect(absoluteUrl("https://cdn.example/x.png")).toBe("https://cdn.example/x.png");
  });
});

describe("settings", () => {
  const mr: GeneralSettings = normalizeSettings({
    siteName: "Migration Republic",
    titleSeparator: "hyphen",
    titleTemplate: "%title% %sep% Migration and Visa Solutions - Registered Migration Agents",
  });

  it("reproduces the live Rank Math title format from the seeded template", () => {
    expect(effectiveTitle(null, "Subclass 189 Visa – Skilled Independent Visa Australia", mr)).toBe(
      "Subclass 189 Visa – Skilled Independent Visa Australia - Migration and Visa Solutions - Registered Migration Agents"
    );
  });

  it("lets a manual title win over the template", () => {
    expect(effectiveTitle("  Custom Title  ", "Post", mr)).toBe("Custom Title");
  });

  it("never falls back to the excerpt for descriptions", () => {
    expect(effectiveDescription(null, "Post", mr)).toBe("");
    expect(effectiveDescription("Manual", "Post", mr)).toBe("Manual");
    const withTpl = { ...mr, descriptionTemplate: "Read about %title% at %sitename%." };
    expect(effectiveDescription("", "Visas", withTpl)).toBe("Read about Visas at Migration Republic.");
  });

  it("expands every separator", () => {
    const s = { siteName: "Site", titleSeparator: "pipe" as const };
    expect(expandTemplate("%title% %sep% %sitename%", { title: "T", settings: s })).toBe("T | Site");
    expect(expandTemplate("%title%  %sep%   %sitename%", { title: "T", settings: { ...s, titleSeparator: "emdash" } })).toBe("T — Site");
  });

  it("normalises a broken stored value back to the defaults", () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_GENERAL_SETTINGS);
    expect(normalizeSettings("garbage")).toEqual(DEFAULT_GENERAL_SETTINGS);
    const n = normalizeSettings({ titleSeparator: "nope", titleTemplate: "no title var", autoTocMinH2: 99, trashRetentionDays: 1 });
    expect(n.titleSeparator).toBe(DEFAULT_GENERAL_SETTINGS.titleSeparator);
    expect(n.titleTemplate).toBe(DEFAULT_GENERAL_SETTINGS.titleTemplate);
    expect(n.autoTocMinH2).toBe(0);
    expect(n.trashRetentionDays).toBe(30);
  });

  it("normalises lists given as text, trims and de-duplicates", () => {
    const n = normalizeSettings({ trustedDomains: "https://www.Legislation.gov.au/x\nlegislation.gov.au\n\n", brandAliases: ["MR", "MR", " Migration Republic "] });
    expect(n.trustedDomains).toEqual(["legislation.gov.au"]);
    expect(n.brandAliases).toEqual(["MR", "Migration Republic"]);
  });

  const valid = {
    siteName: "Migration Republic", titleSeparator: "hyphen", titleTemplate: "%title% %sep% %sitename%",
    twitterSite: "", autoTocMinH2: 0, trashRetentionDays: 30, minWords: 300, organization: { email: "" },
  };

  it("accepts valid settings", () => {
    const r = validateSettings(valid);
    expect(r.ok).toBe(true);
  });

  it.each([
    [{ siteName: "" }, "Site name is required."],
    [{ titleSeparator: "slash" }, "Choose a valid title separator."],
    [{ titleTemplate: "%sitename%" }, "The title template must contain %title%."],
    [{ twitterSite: "brand" }, "X handle must look like @yourbrand."],
    [{ autoTocMinH2: 21 }, "Automatic TOC threshold must be a whole number from 0 to 20."],
    [{ autoTocMinH2: 1.5 }, "Automatic TOC threshold must be a whole number from 0 to 20."],
    [{ organization: { email: "not-an-email" } }, "Organization email is not valid."],
    [{ trashRetentionDays: 400 }, "Trash retention must be 7 to 365 days."],
    [{ minWords: 10 }, "Minimum words must be 50 to 5000."],
    [{ organization: { sameAs: ["linkedin.com/company/x"] } }, "Profile link must be a full http(s) URL."],
  ])("rejects %j with the spec's message", (override, message) => {
    const r = validateSettings({ ...valid, ...override });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toContain(message);
  });

  it("allows a relative logo URL", () => {
    const r = validateSettings({ ...valid, organization: { logoUrl: "/images/logo.png" } });
    expect(r.ok).toBe(true);
  });
});
