import { authorPath, BLOG_INDEX_PATH, EDITORIAL_AUTHOR } from "@/config/site";
import type { GeneralSettings } from "./settings";
import type { ArticleType } from "./types";
import { truncate } from "./text";

/** Schema graph (spec §11.2) and its validator. Browser-safe. */

type Node = Record<string, unknown>;

export interface SchemaAuthor {
  slug: string;
  displayName: string;
  jobTitle?: string | null;
  bio?: string | null;
  sameAs?: string[];
  credentials?: { name?: string; issuedBy?: string }[];
}

export interface SchemaContext {
  siteUrl: string;
  settings: GeneralSettings;
  postType: string;
  url: string; // canonical
  title: string;
  description: string;
  headline: string;
  breadcrumbTitle: string;
  publishedAt: string | null;
  modifiedAt: string | null;
  language: string;
  wordCount: number;
  articleType: ArticleType;
  keywords: string[];
  categories: string[];
  image: { url: string; width?: number | null; height?: number | null } | null;
  authors: SchemaAuthor[];
  primaryEntity: { name: string; sameAs: string } | null;
  /** AEO "Answer summary" (Rank Math box → Schema tab) → Article.abstract. */
  answerSummary?: string;
  /** Cited sources (Schema tab → References) → Article.citation. */
  references?: { title: string; url: string; publisher?: string | null; publishedDate?: string | null }[];
  faq: { question: string; answer: string }[];
  steps: { name: string; text: string }[];
  faqEnabled: boolean;
  howtoEnabled: boolean;
  disableAuto: boolean;
  customJsonLd: unknown;
  customMode: "add" | "replace";
}

const abs = (siteUrl: string, u: string) => (/^https?:\/\//i.test(u) ? u : siteUrl + (u.startsWith("/") ? u : `/${u}`));
const iso = (d: string | null) => (d ? new Date(d).toISOString() : undefined);

export function organizationNode(siteUrl: string, s: GeneralSettings): Node {
  const o = s.organization;
  const node: Node = { "@type": "Organization", "@id": `${siteUrl}/#organization`, name: o.name || s.siteName, url: siteUrl };
  if (o.legalName) node.legalName = o.legalName;
  if (o.logoUrl) node.logo = { "@type": "ImageObject", "@id": `${siteUrl}/#logo`, url: abs(siteUrl, o.logoUrl) };
  if (o.sameAs.length) node.sameAs = o.sameAs;
  if (o.email) node.email = o.email;
  if (o.phone) node.telephone = o.phone;
  return node;
}

export function websiteNode(siteUrl: string, s: GeneralSettings): Node {
  const node: Node = { "@type": "WebSite", "@id": `${siteUrl}/#website`, name: s.siteName, url: siteUrl, publisher: { "@id": `${siteUrl}/#organization` } };
  if (s.alternateName) node.alternateName = s.alternateName;
  return node;
}

export function buildSchemaGraph(ctx: SchemaContext): Node {
  const { siteUrl, url } = ctx;
  const graph: Node[] = [];
  if (!ctx.disableAuto) {
    graph.push(organizationNode(siteUrl, ctx.settings), websiteNode(siteUrl, ctx.settings));
    if (ctx.image?.url) {
      graph.push({
        "@type": "ImageObject",
        "@id": `${url}#primaryimage`,
        url: abs(siteUrl, ctx.image.url),
        ...(ctx.image.width ? { width: ctx.image.width } : {}),
        ...(ctx.image.height ? { height: ctx.image.height } : {}),
      });
    }
    // Home → Blog → Post for posts; Home → Page for everything else (pages have no blog level).
    // The home page itself has no breadcrumb ("Home → Home"), like Rank Math.
    const isHome = url === `${siteUrl}/` || url === siteUrl;
    if (!isHome) {
      const crumbs: Node[] = [{ "@type": "ListItem", position: 1, name: "Home", item: `${siteUrl}/` }];
      if (ctx.postType === "post") crumbs.push({ "@type": "ListItem", position: 2, name: "Blog", item: abs(siteUrl, BLOG_INDEX_PATH) });
      crumbs.push({ "@type": "ListItem", position: crumbs.length + 1, name: ctx.breadcrumbTitle || ctx.title });
      graph.push({ "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: crumbs });
    }

    graph.push({
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: ctx.title,
      ...(ctx.description ? { description: ctx.description } : {}),
      ...(ctx.image?.url ? { primaryImageOfPage: { "@id": `${url}#primaryimage` } } : {}),
      ...(isHome ? {} : { breadcrumb: { "@id": `${url}#breadcrumb` } }),
      isPartOf: { "@id": `${siteUrl}/#website` },
      inLanguage: ctx.language,
      ...(ctx.publishedAt ? { datePublished: iso(ctx.publishedAt) } : {}),
      ...(ctx.modifiedAt ? { dateModified: iso(ctx.modifiedAt) } : {}),
    });

    const realAuthors = ctx.authors.filter((a) => a.slug !== EDITORIAL_AUTHOR.slug);
    let author: Node | Node[];
    if (!realAuthors.length) {
      author = { "@type": "Organization", name: ctx.authors[0]?.displayName || EDITORIAL_AUTHOR.name, url: siteUrl };
    } else {
      const people = realAuthors.map((a) => {
        const id = `${siteUrl}${authorPath(a.slug)}#person`;
        const p: Node = { "@type": "Person", "@id": id, name: a.displayName, worksFor: { "@id": `${siteUrl}/#organization` } };
        if (a.jobTitle) p.jobTitle = a.jobTitle;
        if (a.bio) p.description = a.bio;
        if (a.sameAs?.length) p.sameAs = a.sameAs;
        const creds = (a.credentials ?? []).filter((x) => x.name);
        if (creds.length) {
          p.hasCredential = creds.map((x) => ({
            "@type": "EducationalOccupationalCredential",
            name: x.name,
            ...(x.issuedBy ? { recognizedBy: { "@type": "Organization", name: x.issuedBy } } : {}),
          }));
        }
        graph.push(p);
        return { "@id": id };
      });
      author = people.length === 1 ? people[0] : people;
    }

    const article: Node = {
      "@type": ctx.articleType,
      "@id": `${url}#richSnippet`,
      headline: truncate(ctx.headline || ctx.title, 110),
      ...(ctx.description ? { description: ctx.description } : {}),
      ...(ctx.image?.url ? { image: [abs(siteUrl, ctx.image.url)] } : {}),
      ...(ctx.publishedAt ? { datePublished: iso(ctx.publishedAt) } : {}),
      ...(ctx.modifiedAt ? { dateModified: iso(ctx.modifiedAt) } : {}),
      author,
      publisher: { "@id": `${siteUrl}/#organization` },
      mainEntityOfPage: { "@id": `${url}#webpage` },
      isPartOf: { "@id": `${url}#webpage` },
      inLanguage: ctx.language,
      ...(ctx.wordCount ? { wordCount: ctx.wordCount } : {}),
    };
    const sections = ctx.categories.filter((c) => c.toLowerCase() !== "uncategorized").sort((a, b) => a.localeCompare(b));
    if (sections.length) article.articleSection = sections.join(", ");
    if (ctx.keywords.length) article.keywords = ctx.keywords.join(",");
    if (ctx.primaryEntity?.name) {
      article.about = { "@type": "Thing", name: ctx.primaryEntity.name, ...(ctx.primaryEntity.sameAs ? { sameAs: ctx.primaryEntity.sameAs } : {}) };
    }
    // Answer engines: a concise answer and the sources it rests on (only when the editor filled them).
    if (ctx.answerSummary?.trim()) article.abstract = ctx.answerSummary.trim();
    const cites = (ctx.references ?? []).filter((r) => /^https?:\/\//i.test(r.url));
    if (cites.length) {
      article.citation = cites.map((r) => ({
        "@type": "CreativeWork",
        ...(r.title ? { name: r.title } : {}),
        url: r.url,
        ...(r.publisher ? { publisher: { "@type": "Organization", name: r.publisher } } : {}),
        ...(r.publishedDate ? { datePublished: r.publishedDate } : {}),
      }));
    }
    graph.push(article);

    if (ctx.faqEnabled && ctx.faq.length) {
      graph.push({
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: ctx.faq.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
      });
    }
    if (ctx.howtoEnabled && ctx.steps.length) {
      graph.push({
        "@type": "HowTo",
        "@id": `${url}#howto`,
        name: ctx.title,
        step: ctx.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.name || `Step ${i + 1}`, text: s.text })),
      });
    }
  }

  const custom = normalizeCustom(ctx.customJsonLd);
  if (custom.length) {
    if (ctx.customMode === "replace") {
      const types = new Set(custom.map((n) => String(n["@type"])));
      for (let i = graph.length - 1; i >= 0; i--) if (types.has(String(graph[i]["@type"]))) graph.splice(i, 1);
    }
    graph.push(...custom);
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

function normalizeCustom(value: unknown): Node[] {
  if (!value) return [];
  const v = value as Node;
  if (Array.isArray(value)) return value.filter((x) => x && typeof x === "object") as Node[];
  if (Array.isArray(v["@graph"])) return (v["@graph"] as Node[]).filter((x) => x && typeof x === "object");
  if (typeof value === "object") {
    const rest = { ...v };
    delete rest["@context"];
    return [rest];
  }
  return [];
}

/** Drops site-wide nodes the root layout already prints (spec §11.2). */
export function withoutSiteNodes(graph: Node, siteUrl: string): Node {
  const g = (graph["@graph"] as Node[]) ?? [];
  return { ...graph, "@graph": g.filter((n) => n["@id"] !== `${siteUrl}/#organization` && n["@id"] !== `${siteUrl}/#website`) };
}

// ── Validation ───────────────────────────────────────────────────────────────
export interface SchemaValidation {
  errors: string[];
  warnings: string[];
}

const ARTICLE_TYPES = new Set(["Article", "BlogPosting", "NewsArticle"]);
const isAbs = (u: unknown) => typeof u === "string" && /^https?:\/\//i.test(u);
const isIsoTz = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(d);

export function validateSchemaGraph(root: unknown): SchemaValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!root || typeof root !== "object" || Array.isArray(root)) return { errors: ["The structured data must be a JSON object."], warnings };
  const r = root as Node;
  if (r["@context"] !== "https://schema.org" && r["@context"] !== "http://schema.org") errors.push('The "@context" must be https://schema.org.');
  const nodes: Node[] = Array.isArray(r["@graph"]) ? (r["@graph"] as Node[]) : [r];
  const ids = new Set<string>();
  let articles = 0;
  let pageLike = 0;
  for (const n of nodes) {
    const type = n["@type"];
    const t = Array.isArray(type) ? String(type[0]) : String(type ?? "");
    if (!type) {
      errors.push("Every node needs an @type.");
      continue;
    }
    const id = n["@id"];
    if (id !== undefined) {
      if (!isAbs(id)) errors.push(`The @id "${String(id)}" must be an absolute URL.`);
      if (ids.has(String(id))) errors.push(`The @id "${String(id)}" is used more than once.`);
      ids.add(String(id));
    }
    for (const k of ["datePublished", "dateModified", "uploadDate"]) {
      if (n[k] !== undefined && !isIsoTz(n[k])) errors.push(`${t}: ${k} must be an ISO 8601 date with a timezone.`);
    }
    if (ARTICLE_TYPES.has(t)) {
      articles++;
      pageLike++;
      const headline = typeof n.headline === "string" ? n.headline : "";
      if (!headline) errors.push(`${t}: headline is required.`);
      else if (headline.length > 110) warnings.push(`${t}: the headline is longer than 110 characters.`);
      if (!n.author) errors.push(`${t}: author is required.`);
      if (!n.datePublished) errors.push(`${t}: datePublished is required.`);
      const images = Array.isArray(n.image) ? n.image : n.image ? [n.image] : [];
      if (!images.length) errors.push(`${t}: image is required.`);
      else if (images.some((i) => !isAbs(typeof i === "string" ? i : (i as Node)?.url))) errors.push(`${t}: image URLs must be absolute.`);
      else if (images.length < 3) warnings.push(`${t}: Google recommends 3 image crops (16x9, 4x3, 1x1).`);
      if (!n.dateModified) warnings.push(`${t}: dateModified is recommended.`);
      if (!n.publisher) warnings.push(`${t}: publisher is recommended.`);
      if (!n.mainEntityOfPage) warnings.push(`${t}: mainEntityOfPage is recommended.`);
    }
    if (t === "WebPage" || t === "WebSite" || t === "CollectionPage" || t === "ProfilePage") {
      pageLike++;
      if (!isAbs(n.url)) errors.push(`${t}: url must be absolute.`);
    }
    if (t === "ImageObject" && !isAbs(n.url)) errors.push("ImageObject: url must be absolute.");
    if (t === "Organization") {
      const logo = n.logo as Node | string | undefined;
      const lu = typeof logo === "string" ? logo : logo?.url;
      if (!logo) warnings.push("Organization: add a logo.");
      else if (!isAbs(lu)) errors.push("Organization: the logo URL must be absolute.");
    }
    if (t === "Person" && !n.name) errors.push("Person: name is required.");
    if (t === "BreadcrumbList") {
      const items = (n.itemListElement as Node[]) ?? [];
      if (items.length < 2) errors.push("BreadcrumbList: at least 2 items are required.");
      items.forEach((it, i) => {
        if (it.position !== i + 1) errors.push("BreadcrumbList: positions must run 1..n.");
        if (i < items.length - 1 && !isAbs(it.item)) errors.push("BreadcrumbList: item URLs must be absolute (except the last).");
      });
    }
    if (t === "FAQPage") {
      const qs = (n.mainEntity as Node[]) ?? [];
      if (qs.length < 2) errors.push("FAQPage: at least 2 questions are required.");
      if (qs.some((q) => !q.name || !(q.acceptedAnswer as Node)?.text)) errors.push("FAQPage: every question needs a name and an answer.");
    }
    if (t === "HowTo" && ((n.step as unknown[]) ?? []).length < 3) warnings.push("HowTo: Google recommends at least 3 steps.");
  }
  if (articles > 1) errors.push("Only one Article-type node is allowed.");
  if (!pageLike) warnings.push("There is no Article, WebPage or WebSite node.");
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

/** Parses and validates custom JSON-LD before it is saved. */
export function validateCustomJsonLd(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  let value: unknown;
  try {
    value = JSON.parse(t);
  } catch {
    return { ok: false, error: "Custom JSON-LD is not valid JSON." };
  }
  const nodes = normalizeCustom(value);
  if (!nodes.length) return { ok: false, error: "Custom JSON-LD must be an object, an array of objects or a @graph." };
  if (nodes.some((n) => !n["@type"])) return { ok: false, error: "Every custom JSON-LD node needs an @type." };
  return { ok: true, value };
}
