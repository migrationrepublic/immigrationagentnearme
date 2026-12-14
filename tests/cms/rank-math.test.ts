import { describe, it, expect } from "vitest";
import {
  autoDescriptionFor,
  contentFingerprint,
  rankMathAutoDescription,
  rankMathSavedDescription,
  rankMathScoreFor,
  seoFingerprint,
  truncate,
  wpautop,
  type RankMathSnapshot,
} from "@/modules/cms/core/rank-math";
import { effectiveDescription, effectiveTitle, normalizeSettings } from "@/modules/cms/core/settings";
import { computeView } from "@/modules/cms/core/post-view";
import { emptyPayload } from "@/modules/cms/core/payload";

/** Rank Math 1.0.283 parity (ported from the plugin; proven on all 537 live posts by scripts/cms/check-rank-math-descriptions.mts). */

describe("automatic description (%excerpt%)", () => {
  it("uses the first paragraph that contains the primary keyword", () => {
    const html = "<h2>Intro</h2><p>Last updated: June 2025</p><p>This Privacy Policy explains what we collect.</p>";
    expect(rankMathAutoDescription(html, "privacy policy,data")).toBe("This Privacy Policy explains what we collect.");
  });

  it("falls back to the first paragraph, and to the text when there is none", () => {
    expect(rankMathAutoDescription("<p>First.</p><p>Second.</p>", "missing")).toBe("First.");
    expect(rankMathAutoDescription("<div>Plain text only</div>", "")).toBe("Plain text only");
    expect(rankMathAutoDescription("", "x")).toBe("");
  });

  it("cuts at a word boundary to 160 characters, without an ellipsis", () => {
    const long = "word ".repeat(60).trim();
    const out = rankMathAutoDescription(`<p>${long}</p>`, "");
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("word")).toBe(true);
    expect(truncate("a".repeat(200), 160)).toBe(""); // no space at all: Rank Math prints nothing
  });

  it("keeps PHP whitespace rules: a no-break space is not collapsed", () => {
    expect(rankMathAutoDescription("<p>Visa  officially</p>", "")).toBe("Visa  officially");
    expect(rankMathAutoDescription("<p>Visa  \n officially</p>", "")).toBe("Visa officially");
  });

  it("wpautop makes paragraphs from blank lines", () => {
    expect(wpautop("One\n\nTwo")).toBe("<p>One</p>\n<p>Two</p>\n");
  });

  it("saved descriptions are cleaned like Rank Math prints them", () => {
    expect(rankMathSavedDescription("  Learn how to  sponsor\n workers &amp; more ")).toBe("Learn how to sponsor workers & more");
  });
});

describe("title and description order", () => {
  const settings = normalizeSettings({ siteName: "Migration and Visa Solutions - Registered Migration Agents", titleSeparator: "hyphen" });
  it("expands Rank Math variables in a saved title", () => {
    expect(effectiveTitle("%title%", "Yes We Provide", settings)).toBe("Yes We Provide");
    expect(effectiveTitle("", "Page", settings)).toBe("Page - Migration and Visa Solutions - Registered Migration Agents");
  });
  it("saved description, else the automatic one", () => {
    expect(effectiveDescription("Saved.", "T", settings, "Auto.")).toBe("Saved.");
    expect(effectiveDescription("", "T", settings, "Auto.")).toBe("Auto.");
    expect(effectiveDescription("", "T", settings)).toBe("");
  });
});

describe("Rank Math snapshot", () => {
  const p = { title: "T", slug: "t", focusKeyword: "kw", additionalKeywords: ["b"], seoTitleRaw: "", metaDescriptionRaw: "" };
  const body = "<p>Body with kw.</p>";
  const snap: RankMathSnapshot = { score: 95, autoDescription: "What WordPress printed", contentHash: contentFingerprint(body), primaryKeyword: "kw", seoHash: seoFingerprint(p) };

  it("keeps WordPress's description and score while nothing changed", () => {
    expect(autoDescriptionFor(snap, body, p)).toBe("What WordPress printed");
    expect(rankMathScoreFor(snap, body, p)).toBe(95);
  });

  it("recomputes after the content or the keyword changes; the score is dropped after any SEO edit", () => {
    expect(autoDescriptionFor(snap, "<p>New text with kw.</p>", p)).toBe("New text with kw.");
    expect(autoDescriptionFor(snap, body, { ...p, focusKeyword: "other" })).toBe("Body with kw.");
    expect(autoDescriptionFor(snap, body, { ...p, seoTitleRaw: "x" })).toBe("What WordPress printed");
    expect(rankMathScoreFor(snap, body, { ...p, seoTitleRaw: "x" })).toBeNull();
    expect(rankMathScoreFor(snap, "<p>edited</p>", p)).toBeNull();
    expect(rankMathScoreFor(null, body, p)).toBeNull();
  });

  it("computeView shows Rank Math's score and description for an unchanged import", () => {
    const settings = normalizeSettings({});
    const payload = { ...emptyPayload("page", "Article"), title: "T", slug: "t", focusKeyword: "kw", bodyJson: { blocks: [{ type: "html", data: { html: "<p>Body with kw.</p>" } }] } };
    const ctx = { settings, siteUrl: "https://example.test", legacyPath: null, keywordUsedBefore: 0, brokenLinkCount: 0, featuredImage: null };
    const plain = computeView(payload, ctx);
    const snapshot: RankMathSnapshot = { score: 88, autoDescription: "Printed by WordPress", contentHash: contentFingerprint(plain.render.html), primaryKeyword: "kw", seoHash: seoFingerprint(payload) };
    const view = computeView({ ...payload, rankMath: snapshot }, ctx);
    expect(view.sheet.total).toBe(88);
    expect(view.rankMathScore).toBe(88);
    expect(view.metaDescription).toBe("Printed by WordPress");
    const edited = computeView({ ...payload, rankMath: snapshot, title: "T2" }, ctx);
    expect(edited.rankMathScore).toBeNull();
    expect(edited.sheet.total).toBe(computeView({ ...payload, title: "T2" }, ctx).sheet.total);
  });
});
