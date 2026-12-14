import { describe, it, expect } from "vitest";
import {
  keywordTokens, countKeywordOccurrences, combinedKeywordDensity, densityStatus, focusKeywordList,
  keywordNearTitleStart, analyzeKeywordDensities,
} from "@/modules/cms/core/keywords";
import { buildChecklist, type ChecklistInput } from "@/modules/cms/core/rankmath-checks";
import { scoreSeo, gradeFor, type ScoreInput } from "@/modules/cms/core/seo-score";
import { sanitizeHtml, isSafeUrl } from "@/modules/cms/core/sanitizer";
import { renderBlocksToHtml, insertAutoToc, blockIssues, headingWarnings } from "@/modules/cms/core/blocks";
import { validateRobots, testRobots, ensureRequiredRules, setAiCrawlerBlocked, isAiCrawlerBlocked, lineDiff } from "@/modules/cms/core/robots-rules";
import { buildSchemaGraph, validateSchemaGraph, validateCustomJsonLd, withoutSiteNodes, type SchemaContext } from "@/modules/cms/core/schema";
import { checkSingleHop, normalizePath, matchRedirect, type RedirectRuleLike } from "@/modules/cms/core/redirect-rules";
import { coercePayload, emptyPayload, canonicalError, payloadKey } from "@/modules/cms/core/payload";
import { computeView } from "@/modules/cms/core/post-view";
import { normalizeSettings } from "@/modules/cms/core/settings";
import { robotsContent, renderSeoHead } from "@/modules/cms/core/head";
import { runSeoAnalysis, fleschReadingEase, calculatePixelWidth } from "@/modules/cms/core/analysis";

const filler = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

// ── §19 required: focus keywords ────────────────────────────────────────────
describe("focus keywords (spec §8.0)", () => {
  it("tokenises case-, hyphen- and accent-insensitively and drops apostrophes", () => {
    expect(keywordTokens("Skilled-Migration")).toEqual(["skilled", "migration"]);
    expect(keywordTokens("Café's Visa")).toEqual(["cafes", "visa"]);
  });

  it("counts occurrences on word boundaries, case-insensitively, without overlap", () => {
    expect(countKeywordOccurrences("Visa visa VISA", "visa")).toBe(3);
    expect(countKeywordOccurrences("visas supervisa visa", "visa")).toBe(1);
    expect(countKeywordOccurrences("skilled-migration and skilled migration", "skilled migration")).toBe(2);
    expect(countKeywordOccurrences("a a a a", "a a")).toBe(2); // no overlap
  });

  it("computes density as occurrences ÷ words × 100, rounded to 2 decimals", () => {
    const text = `partner visa ${filler(298)}`;
    expect(combinedKeywordDensity(text, ["partner visa"], 300).density).toBe(0.33);
  });

  it("combined density: 20 + 10 + 6 occurrences in 2,000 words = 1.8%", () => {
    const text = [
      ...Array(20).fill("skilled visa"),
      ...Array(10).fill("pr pathway"),
      ...Array(6).fill("points test"),
      filler(2000 - 72),
    ].join(" ");
    const r = combinedKeywordDensity(text, ["skilled visa", "pr pathway", "points test"], 2000);
    expect(r).toEqual({ occurrences: 36, density: 1.8 });
  });

  it("never double-counts a short keyword inside a longer one", () => {
    const text = `retail sales retail sales retail ${filler(95)}`;
    const r = combinedKeywordDensity(text, ["retail", "retail sales"], 100);
    expect(r.occurrences).toBe(3); // 2× "retail sales" + 1 standalone "retail"
  });

  it("flags stuffing and bands densities", () => {
    expect(densityStatus(0)).toBe("failed");
    expect(densityStatus(0.5)).toBe("needs_improvement");
    expect(densityStatus(1.5)).toBe("passed");
    expect(densityStatus(2.5)).toBe("passed");
    expect(densityStatus(3)).toBe("failed");
  });

  it("de-duplicates keywords (case/hyphen) and caps at 5, primary first (Rank Math editor parity)", () => {
    expect(focusKeywordList("Partner Visa", ["partner-visa", "PR", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j"])).toEqual(["Partner Visa", "PR", "a", "b", "c"]);
    expect(focusKeywordList("", ["x"])).toEqual(["x"]);
  });

  it("first-half title rule", () => {
    expect(keywordNearTitleStart("Partner Visa Guide for 2026 Applicants", "partner visa")).toBe(true);
    expect(keywordNearTitleStart("The Complete 2026 Guide to Australian Partner Visa", "partner visa")).toBe(false);
  });

  it("per-keyword breakdown marks secondaries that never appear as needs improvement", () => {
    const d = analyzeKeywordDensities(`partner visa ${filler(98)}`, ["partner visa", "spouse visa"], 100);
    expect(d[0]).toMatchObject({ primary: true, occurrences: 1, density: 1, status: "passed" });
    expect(d[1]).toMatchObject({ primary: false, occurrences: 0, status: "needs_improvement" });
  });
});

const baseInput = (over: Partial<ScoreInput> = {}): ScoreInput => ({
  focusKeyword: "partner visa",
  additionalKeywords: [],
  seoTitle: "Partner Visa Guide 2026: The Complete Checklist",
  metaDescription: "Everything about the partner visa in Australia.",
  url: "https://migrationrepublic.com.au/partner-visa-guide/",
  bodyHtml: `<p>The partner visa lets you join your partner. ${filler(50)}</p><h2 id="a">Partner visa costs</h2><p>${filler(100)} <a href="/subclass-820/">820</a> <a href="https://immi.homeaffairs.gov.au/">Home Affairs</a></p>`,
  keywordUsedBefore: 0,
  siteHost: "migrationrepublic.com.au",
  featuredImage: null,
  autoSchemaEnabled: true,
  brokenLinkCount: 0,
  robotsIndex: true,
  canonicalUrl: "",
  ...over,
});

describe("checklist and score (spec §8.1–8.2)", () => {
  it("uses the spec's exact messages", () => {
    const c = buildChecklist(baseInput() as ChecklistInput);
    const all = Object.values(c.groups).flat();
    const byId = Object.fromEntries(all.map((x) => [x.id, x]));
    expect(byId.b1.message).toBe("Hurray! You're using Focus Keyword in the SEO Title.");
    expect(byId.a7.message).toBe("You are linking to other resources on your website which is great.");
    expect(byId.a8.message).toBe("You haven't used this Focus Keyword before.");
    expect(byId.t1.message).toBe("Focus Keyword used at the beginning of SEO title.");
    expect(all.map((x) => x.id).sort()).toEqual(
      ["b1", "b2", "b3", "b4", "b5", "b6", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "t1", "t2", "t3", "t4", "c1", "c2", "c3"].sort()
    );
  });

  it("the featured image passes c3 (media) and a2 (keyword in alt)", () => {
    const without = buildChecklist(baseInput());
    const withImg = buildChecklist(baseInput({ featuredImage: { url: "https://x/i.webp", alt: "Partner visa couple" } }));
    const find = (c: typeof without, id: string) => Object.values(c.groups).flat().find((x) => x.id === id)!;
    expect(find(without, "c3").status).toBe("fail");
    expect(find(withImg, "c3").status).toBe("pass");
    expect(find(without, "a2").status).toBe("fail");
    expect(find(withImg, "a2").status).toBe("pass");
  });

  it("secondary keywords raise the combined density (a3) and the score", () => {
    const body = `<p>${["partner visa", "spouse visa", "de facto visa"].join(" ")} ${filler(140)}</p>`;
    const one = scoreSeo(baseInput({ bodyHtml: body }));
    const three = scoreSeo(baseInput({ bodyHtml: body, additionalKeywords: ["spouse visa", "de facto visa"] }));
    expect(three.checklist.facts.combined.density).toBeGreaterThan(one.checklist.facts.combined.density);
    expect(three.total).toBeGreaterThanOrEqual(one.total);
  });

  it("recalculates when keywords or content change", () => {
    const a = scoreSeo(baseInput());
    const b = scoreSeo(baseInput({ focusKeyword: "something unrelated" }));
    const c2 = scoreSeo(baseInput({ bodyHtml: "" }));
    expect(a.total).toBeGreaterThan(b.total);
    expect(c2.total).toBe(0); // no words and no image → every category 0
  });

  it("totals 100 points across five categories and grades", () => {
    const s = scoreSeo(baseInput());
    expect(s.categories.reduce((n, c) => n + c.max, 0)).toBe(100);
    expect(gradeFor(91)).toBe("Excellent");
    expect(gradeFor(59)).toBe("Poor");
  });

  it("a3 messages", () => {
    const zero = buildChecklist(baseInput({ bodyHtml: `<p>${filler(100)}</p>` }));
    expect(Object.values(zero.groups).flat().find((x) => x.id === "a3")!.message).toBe("Keyword Density is 0. Aim for around 1% Keyword Density.");
    const stuffed = buildChecklist(baseInput({ bodyHtml: `<p>${Array(10).fill("partner visa").join(" ")} ${filler(80)}</p>` }));
    expect(Object.values(stuffed.groups).flat().find((x) => x.id === "a3")!.message).toMatch(/too high; reduce it to avoid keyword stuffing\.$/);
  });
});

// ── §19: sanitizer (XSS) ─────────────────────────────────────────────────────
describe("sanitizer", () => {
  it.each([
    ['<p onclick="x()">hi</p>', "<p>hi</p>"],
    ["<script>alert(1)</script><p>ok</p>", "<p>ok</p>"],
    ['<a href="javascript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="&#106;avascript:alert(1)">x</a>', "<a>x</a>"],
    ['<a href="java\tscript:alert(1)">x</a>', "<a>x</a>"],
    ['<img src="data:image/png;base64,AAA" alt="a">', '<img alt="a">'],
    ["<iframe src=https://evil></iframe><p>t</p>", "<p>t</p>"],
    ["<svg><script>x</script></svg>ok", "ok"],
    ["<h1>T</h1><h5>u</h5><b>b</b><i>i</i>", "<h2>T</h2><h4>u</h4><strong>b</strong><em>i</em>"],
    ["1 < 2 > 0", "1 &lt; 2 &gt; 0"],
    ['<p style="color:red" class="lead">x</p>', '<p class="lead">x</p>'],
    ["<div><p>unclosed", "<div><p>unclosed</p></div>"],
  ])("%s", (input, expected) => {
    expect(sanitizeHtml(input)).toBe(expected);
  });

  it("forces rel=noopener on target=_blank", () => {
    expect(sanitizeHtml('<a href="https://x.com" target="_blank" rel="nofollow">x</a>')).toBe(
      '<a href="https://x.com" target="_blank" rel="nofollow noopener">x</a>'
    );
  });

  it("allows http(s), mailto, tel and relative URLs only", () => {
    expect(isSafeUrl("/a")).toBe(true);
    expect(isSafeUrl("mailto:a@b.c")).toBe(true);
    expect(isSafeUrl("vbscript:x")).toBe(false);
  });

  it("keeps the TOC placeholder", () => {
    expect(sanitizeHtml("<!-- TOC_PLACEHOLDER --><!-- other -->")).toBe("<!-- TOC_PLACEHOLDER -->");
  });
});

// ── §19: block renderer ──────────────────────────────────────────────────────
describe("block renderer", () => {
  it("gives headings unique ids and builds the TOC from H2/H3", () => {
    const r = renderBlocksToHtml([
      { type: "toc", data: {} },
      { type: "heading", data: { level: 2, text: "Costs" } },
      { type: "heading", data: { level: 3, text: "Costs" } },
      { type: "paragraph", data: { text: "Hello <b>world</b> <script>x</script>" } },
    ]);
    expect(r.html).toContain('<h2 id="costs">Costs</h2>');
    expect(r.html).toContain('<h3 id="costs-2">Costs</h3>');
    expect(r.html).toContain('<nav class="toc"><p class="toc-title">Table of Contents</p><ol class="toc-list"><li class="toc-item toc-level-2"><a href="#costs">Costs</a></li>');
    expect(r.html).toContain("<p>Hello <strong>world</strong></p>");
    expect(r.html).not.toContain("<script");
  });

  it("removes the TOC when there are no headings", () => {
    expect(renderBlocksToHtml([{ type: "toc", data: {} }, { type: "paragraph", data: { text: "x" } }]).html).toBe("\n<p>x</p>".trim());
  });

  it("renders FAQ as an H2 section with H3 questions that join the outline", () => {
    const r = renderBlocksToHtml([{ type: "faq", data: { heading: "FAQ", items: [{ question: "How long?", answer: "12 months." }, { question: "Cost?", answer: "$9,365." }] } }]);
    expect(r.html).toMatch(/<section class="faq"><h2 id="faq">FAQ<\/h2><div class="faq-item"><h3 id="how-long">How long\?<\/h3>/);
    expect(r.headings.map((h) => h.level)).toEqual([2, 3, 3]);
  });

  it("gives raw_html headings ids so they join the TOC, and sanitizes it", () => {
    const r = renderBlocksToHtml([{ type: "raw_html", data: { html: '<h2>Overview</h2><p onclick="x">a</p><!-- TOC_PLACEHOLDER -->' } }]);
    expect(r.html).toContain('<h2 id="overview">Overview</h2>');
    expect(r.html).toContain('<nav class="toc">');
    expect(r.html).not.toContain("onclick");
  });

  it("counts words and reading time (225 wpm)", () => {
    const r = renderBlocksToHtml([{ type: "paragraph", data: { text: filler(450) } }]);
    expect(r.wordCount).toBe(450);
    expect(r.readingTimeMin).toBe(2);
  });

  it("auto TOC respects the threshold and an existing TOC", () => {
    const html = '<p>a</p><h2 id="x">X</h2><h2 id="y">Y</h2>';
    expect(insertAutoToc(html, 3)).toBe(html);
    expect(insertAutoToc(html, 2)).toContain('<p>a</p><nav class="toc">');
  });

  it("reports blocking FAQ/steps problems and heading warnings", () => {
    const issues = blockIssues([{ type: "faq", data: { items: [{ question: "Q", answer: "" }] } }, { type: "heading", data: { text: "" } }]);
    expect(issues.find((i) => i.code === "faq_empty_item")?.blocking).toBe(true);
    expect(issues.find((i) => i.code === "heading_empty")?.blocking).toBe(false);
    expect(headingWarnings([{ level: 3, text: "a" }, { level: 2, text: "b" }, { level: 4, text: "c" }])).toEqual(
      expect.arrayContaining(["The first heading should be an H2.", '"c" skips a heading level (H2 → H4).'])
    );
  });
});

// ── §19: robots validation and tester ───────────────────────────────────────
describe("robots.txt", () => {
  const live = "User-Agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\n\nSitemap: https://migrationrepublic.com.au/sitemap_index.xml\n";

  it("follows Google matching: longest rule wins, Allow wins ties, wildcards", () => {
    expect(testRobots(live, "/wp-admin/admin-ajax.php", "Googlebot")).toMatchObject({ allowed: true, rule: "Allow: /wp-admin/admin-ajax.php" });
    expect(testRobots(live, "/wp-admin/x", "Googlebot").allowed).toBe(false);
    expect(testRobots("User-agent: *\nDisallow: /*.pdf$\n", "/a/b.pdf", "Bingbot").allowed).toBe(false);
    expect(testRobots("User-agent: *\nDisallow: /*.pdf$\n", "/a/b.pdf?x", "Bingbot").allowed).toBe(true);
    expect(testRobots("User-agent: *\nDisallow: /p\nAllow: /p\n", "/p", "Googlebot").allowed).toBe(true);
  });

  it("uses the most specific agent group, falling back to *", () => {
    const c = "User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n";
    expect(testRobots(c, "/x", "Googlebot").allowed).toBe(true);
    expect(testRobots(c, "/x", "GPTBot").allowed).toBe(false);
  });

  it("the live rules have no errors or dangers", () => {
    expect(validateRobots(live)).toEqual({ errors: [], dangers: [], warnings: [] });
  });

  it("reports errors, dangers and warnings", () => {
    const v = validateRobots("Disallow: /x\nNoindex: /y\nUser-agent: *\nDisallow: /\nCrawl-delay: 5\nSitemap: /s.xml");
    expect(v.errors.some((e) => e.includes("must come after a User-agent"))).toBe(true);
    expect(v.errors.some((e) => e.includes("not a valid robots.txt directive"))).toBe(true);
    expect(v.errors.some((e) => e.includes("Sitemap URL must be absolute"))).toBe(true);
    expect(v.dangers).toContain("All crawlers are blocked from the whole site.");
    expect(v.warnings.some((w) => w.includes("Crawl-delay is ignored by Google"))).toBe(true);
    const imgs = validateRobots("User-agent: Googlebot\nDisallow: /wp-content/\n");
    expect(imgs.dangers).toContain("Googlebot is blocked from images (/wp-content/uploads/).");
  });

  it("always adds the required disallows to the * group", () => {
    const out = ensureRequiredRules(live);
    expect(out).toContain("Disallow: /admin/\nDisallow: /seo-admin/\nDisallow: /api/");
    expect(ensureRequiredRules(out)).toBe(out);
  });

  it("toggles AI crawler groups and diffs lines", () => {
    const blocked = setAiCrawlerBlocked(live, "GPTBot", true);
    expect(isAiCrawlerBlocked(blocked, "GPTBot")).toBe(true);
    expect(isAiCrawlerBlocked(setAiCrawlerBlocked(blocked, "GPTBot", false), "GPTBot")).toBe(false);
    expect(lineDiff("a\nb", "a\nc")).toEqual([{ type: "same", text: "a" }, { type: "del", text: "b" }, { type: "add", text: "c" }]);
  });
});

// ── §19: schema ──────────────────────────────────────────────────────────────
describe("schema graph", () => {
  const settings = normalizeSettings({ siteName: "Migration Republic", organization: { name: "Migration Republic", logoUrl: "/images/logo.png" } });
  const ctx = (over: Partial<SchemaContext> = {}): SchemaContext => ({
    siteUrl: "https://migrationrepublic.com.au",
    settings,
    postType: "post",
    url: "https://migrationrepublic.com.au/partner-visa-guide/",
    title: "Partner Visa Guide",
    description: "d",
    headline: "",
    breadcrumbTitle: "",
    publishedAt: "2026-11-21T07:39:00Z",
    modifiedAt: "2026-11-22T07:39:00Z",
    language: "en-US",
    wordCount: 900,
    articleType: "BlogPosting",
    keywords: ["partner visa", "spouse visa"],
    categories: ["Uncategorized", "Partner", "Family"],
    image: { url: "/wp-content/uploads/2026/11/x.webp", width: 1200, height: 630 },
    authors: [{ slug: "editorial-team", displayName: "Migration Republic Editorial Team" }],
    primaryEntity: { name: "Partner visa", sameAs: "https://en.wikipedia.org/wiki/Partner_visa" },
    faq: [{ question: "Q1?", answer: "A1" }, { question: "Q2?", answer: "A2" }],
    steps: [],
    faqEnabled: true,
    howtoEnabled: true,
    disableAuto: false,
    customJsonLd: null,
    customMode: "add",
    ...over,
  });

  it("builds the Rank Math profile: #richSnippet, editorial Organization author, sorted sections, comma keywords", () => {
    const g = buildSchemaGraph(ctx());
    const nodes = g["@graph"] as Record<string, unknown>[];
    const article = nodes.find((n) => n["@type"] === "BlogPosting")!;
    expect(article["@id"]).toBe("https://migrationrepublic.com.au/partner-visa-guide/#richSnippet");
    expect(article.author).toEqual({ "@type": "Organization", name: "Migration Republic Editorial Team", url: "https://migrationrepublic.com.au" });
    expect(article.articleSection).toBe("Family, Partner");
    expect(article.keywords).toBe("partner visa,spouse visa");
    expect(nodes.find((n) => n["@type"] === "FAQPage")).toBeTruthy();
    const crumbs = (nodes.find((n) => n["@type"] === "BreadcrumbList")!.itemListElement as Record<string, unknown>[]).map((i) => i.name);
    expect(crumbs).toEqual(["Home", "Blog", "Partner Visa Guide"]);
  });

  it("validates cleanly apart from the 3-crop recommendation", () => {
    const v = validateSchemaGraph(buildSchemaGraph(ctx()));
    expect(v.errors).toEqual([]);
  });

  it("pages get Home → Page breadcrumbs; real authors become Person nodes", () => {
    const g = buildSchemaGraph(ctx({ postType: "visa_subclass", authors: [{ slug: "ali", displayName: "Ali", jobTitle: "Registered Migration Agent" }] }));
    const nodes = g["@graph"] as Record<string, unknown>[];
    expect((nodes.find((n) => n["@type"] === "BreadcrumbList")!.itemListElement as unknown[]).length).toBe(2);
    expect(nodes.find((n) => n["@type"] === "Person")!["@id"]).toBe("https://migrationrepublic.com.au/author/ali/#person");
  });

  it("the home page has no breadcrumb (like Rank Math) and still validates", () => {
    const g = buildSchemaGraph(ctx({ postType: "visa_subclass", url: "https://migrationrepublic.com.au/" }));
    const nodes = g["@graph"] as Record<string, unknown>[];
    expect(nodes.some((n) => n["@type"] === "BreadcrumbList")).toBe(false);
    expect(nodes.find((n) => n["@type"] === "WebPage")!.breadcrumb).toBeUndefined();
    expect(validateSchemaGraph(g).errors).toEqual([]);
  });

  it("reports missing required fields and duplicate article nodes", () => {
    const v = validateSchemaGraph({ "@context": "https://schema.org", "@graph": [{ "@type": "Article" }, { "@type": "BlogPosting", headline: "x", author: {}, datePublished: "2026-01-01", image: "rel.png" }] });
    expect(v.errors).toEqual(expect.arrayContaining(["Article: headline is required.", "Only one Article-type node is allowed.", "BlogPosting: datePublished must be an ISO 8601 date with a timezone."]));
  });

  it("custom JSON-LD: add, replace and validation", () => {
    const custom = { "@type": "FAQPage", "@id": "https://migrationrepublic.com.au/p/#custom", mainEntity: [] };
    const replaced = buildSchemaGraph(ctx({ customJsonLd: custom, customMode: "replace" }));
    expect((replaced["@graph"] as Record<string, unknown>[]).filter((n) => n["@type"] === "FAQPage")).toHaveLength(1);
    expect(validateCustomJsonLd("{bad")).toEqual({ ok: false, error: "Custom JSON-LD is not valid JSON." });
    expect(validateCustomJsonLd('{"name":"x"}').ok).toBe(false);
    expect(validateCustomJsonLd("").ok).toBe(true);
  });

  it("drops site-wide nodes for the public page", () => {
    const g = withoutSiteNodes(buildSchemaGraph(ctx()), "https://migrationrepublic.com.au");
    expect((g["@graph"] as Record<string, unknown>[]).some((n) => n["@type"] === "Organization")).toBe(false);
  });
});

// ── §19: redirects ───────────────────────────────────────────────────────────
describe("redirect loop/chain detection", () => {
  const host = "migrationrepublic.com.au";
  const rules: RedirectRuleLike[] = [
    { source_path: "/b", match_type: "exact", target_url: "/c/", http_code: 301, active: true },
    { source_path: "/x", match_type: "exact", target_url: "/y", http_code: 301, active: true },
  ];

  it("normalises paths (query, hash, trailing slash, absolute URLs)", () => {
    expect(normalizePath("/old-slug/?utm=1#x")).toBe("/old-slug");
    expect(normalizePath("https://migrationrepublic.com.au/a/")).toBe("/a");
    expect(normalizePath("/")).toBe("/");
  });

  it("matches with and without a trailing slash", () => {
    expect(matchRedirect(rules, "/b/")?.target_url).toBe("/c/");
  });

  it("refuses chains, pointing at the final URL", () => {
    expect(checkSingleHop("/a", "/b/", rules, host)).toMatchObject({ ok: false, kind: "chain", finalUrl: "/c/" });
  });

  it("refuses loops", () => {
    expect(checkSingleHop("/y", "/x", rules, host)).toMatchObject({ ok: false, kind: "loop", message: "This redirect would create a loop." });
    expect(checkSingleHop("/a", "/a/", rules, host)).toMatchObject({ ok: false, kind: "loop" });
  });

  it("accepts single hops and external targets", () => {
    expect(checkSingleHop("/a", "/c/", rules, host)).toEqual({ ok: true });
    expect(checkSingleHop("/a", "https://example.com/b", rules, host)).toEqual({ ok: true });
  });
});

// ── payload, live view, head, analysis ──────────────────────────────────────
describe("payload coercion and live view", () => {
  it("coerces untrusted JSON field by field and caps keywords at 5", () => {
    const saved = emptyPayload();
    const p = coercePayload({ title: "  T  ", robotsIndex: "yes", focusKeyword: "a", additionalKeywords: ["b", "c", "d", "e", "f", "g", "h", "i", "j", "k"], authorIds: ["bad", "11111111-1111-4111-8111-111111111111"] }, saved);
    expect(p.title).toBe("T");
    expect(p.robotsIndex).toBe(true); // invalid type → saved value
    expect(p.additionalKeywords).toEqual(["b", "c", "d", "e"]);
    expect(p.authorIds).toEqual(["11111111-1111-4111-8111-111111111111"]);
  });

  it("dirty key ignores version", () => {
    expect(payloadKey({ ...emptyPayload(), version: 3 })).toBe(payloadKey({ ...emptyPayload(), version: 9 }));
  });

  it("canonical rules", () => {
    expect(canonicalError("")).toBeNull();
    expect(canonicalError("https://x.com/a")).toBeNull();
    expect(canonicalError("/relative")).toBe("Canonical URL must be an absolute https:// URL.");
    expect(canonicalError("javascript:alert(1)")).toBe("Canonical URL must be an absolute https:// URL.");
    expect(canonicalError("https://x.com/a#b")).toBe("Canonical URL must not contain a #fragment.");
  });

  it("computes the effective title from the template and the /{slug}/ URL", () => {
    const settings = normalizeSettings({ siteName: "Migration Republic", titleSeparator: "hyphen", titleTemplate: "%title% %sep% %sitename%" });
    const v = computeView({ ...emptyPayload(), title: "Partner Visa", slug: "partner-visa" }, { settings, siteUrl: "https://migrationrepublic.com.au", legacyPath: null, keywordUsedBefore: 0, brokenLinkCount: 0, featuredImage: null });
    expect(v.seoTitle).toBe("Partner Visa - Migration Republic");
    expect(v.url).toBe("https://migrationrepublic.com.au/partner-visa/");
  });

  it("prints exactly one robots tag with every directive", () => {
    expect(robotsContent(true, true)).toBe("index, follow, max-video-preview:-1, max-image-preview:large, max-snippet:-1");
    expect(robotsContent(false, true, { nosnippet: true, noarchive: true })).toBe("noindex, follow, max-video-preview:-1, max-image-preview:large, nosnippet, noarchive");
    const head = renderSeoHead({
      title: "T", description: "", canonical: "https://x/a/", robots: robotsContent(true, true), siteName: "S", ogType: "article", ogTitle: "T",
      ogDescription: "", image: null, publishedTime: null, modifiedTime: null, section: null, authors: [], twitterCard: "summary_large_image",
      twitterSite: "", twitterTitle: "T", twitterDescription: "", jsonLd: { "@context": "https://schema.org" },
    });
    expect(head.html.match(/name="robots"/g)).toHaveLength(1);
    expect(head.html).not.toContain('name="description"'); // no description saved → no tag
  });

  it("extended analysis returns all groups and a Flesch score", () => {
    expect(fleschReadingEase("The cat sat on the mat. It was happy.")).toBeGreaterThan(80);
    expect(calculatePixelWidth("Hello")).toBeGreaterThan(0);
    const r = runSeoAnalysis({
      title: "How to apply", seoTitle: "How to apply for a partner visa", metaDescription: "", slug: "apply-partner-visa", url: "https://x/apply-partner-visa/",
      bodyHtml: "<p>A partner visa is a visa for partners.</p>", focusKeyword: "partner visa", additionalKeywords: [], customH1: "", robotsIndex: true,
      canonicalUrl: "", sitemapInclude: true, featuredImage: null, schemaErrors: 0, schemaWarnings: 0, duplicateTitles: 0, duplicateDescriptions: 0,
      keywordUsedBefore: 0, brokenLinks: 0, socialComplete: false, siteHost: "x", trustedDomains: [], brandAliases: [], authorsWithCredentials: 0,
      authorCount: 0, organizationComplete: false, referenceCount: 0, publishedAt: null, modifiedAt: null, reviewIntervalMonths: 12, reviewedAt: null,
      primaryQuestion: "How do I apply?", relatedQuestions: [], answerSummary: "", primaryEntityName: "", hasFaq: false, hasSteps: false, originalInsight: "",
    });
    for (const g of [r.basic, r.additional, r.readability, r.technical, r.geo, r.aeo]) expect(g.score).toBeGreaterThanOrEqual(0);
    expect(r.aeo.checks.find((c) => c.id === "Q8")?.status).toBe("failed"); // "how" question without steps
  });
});
