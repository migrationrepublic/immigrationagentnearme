import { SITE_NAME_FALLBACK } from "@/config/site";
import { rankMathSavedDescription, truncate } from "./rank-math";

/**
 * Site-wide SEO settings (spec §7.13, §18). Browser-safe.
 *
 * - normalizeSettings(): lenient, used on READ. A broken stored value falls
 *   back to the defaults and never takes the site down.
 * - validateSettings(): strict, used on SAVE, with the spec's exact messages.
 */

export const SEPARATORS = {
  hyphen: "-",
  pipe: "|",
  colon: ":",
  dot: "·",
  emdash: "—",
} as const;
export type SeparatorKey = keyof typeof SEPARATORS;

export interface OrganizationSettings {
  name: string;
  legalName: string;
  logoUrl: string;
  description: string;
  sameAs: string[];
  phone: string;
  email: string;
  address: string;
}

export interface GeneralSettings {
  siteName: string;
  alternateName: string;
  titleSeparator: SeparatorKey;
  titleTemplate: string;
  descriptionTemplate: string;
  organization: OrganizationSettings;
  defaultSocialImage: string;
  twitterSite: string;
  requireFeaturedImage: boolean;
  autoTocMinH2: number;
  trashRetentionDays: number;
  minWords: number;
  trustedDomains: string[];
  brandAliases: string[];
}

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
  siteName: SITE_NAME_FALLBACK,
  alternateName: "",
  titleSeparator: "pipe",
  titleTemplate: "%title% %sep% %sitename%",
  descriptionTemplate: "",
  organization: {
    name: SITE_NAME_FALLBACK,
    legalName: "",
    logoUrl: "",
    description: "",
    sameAs: [],
    phone: "",
    email: "",
    address: "",
  },
  defaultSocialImage: "",
  twitterSite: "",
  requireFeaturedImage: true,
  autoTocMinH2: 0,
  trashRetentionDays: 30,
  minWords: 300,
  trustedDomains: [],
  brandAliases: [],
};

// ── helpers ──────────────────────────────────────────────────────────────────
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string) => (typeof v === "string" ? v.trim() : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const int = (v: unknown, fallback: number, min: number, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
/** Accepts an array or a newline-separated string; trims, drops blanks and duplicates. */
export function toLines(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\r?\n/) : [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const t = item.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
const isHttpUrl = (v: string) => {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};
/** A site-relative path ("/images/logo.png") or a full http(s) URL. */
const isUrlOrPath = (v: string) => v.startsWith("/") && !v.startsWith("//") ? true : isHttpUrl(v);
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const toDomain = (v: string) => v.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");

// ── normalize (lenient, for reads) ───────────────────────────────────────────
export function normalizeSettings(raw: unknown): GeneralSettings {
  const d = DEFAULT_GENERAL_SETTINGS;
  if (!isObj(raw)) return structuredClone(d);
  const org = isObj(raw.organization) ? raw.organization : {};
  const sep = str(raw.titleSeparator, d.titleSeparator);
  const template = str(raw.titleTemplate, d.titleTemplate);
  return {
    siteName: str(raw.siteName, d.siteName) || d.siteName,
    alternateName: str(raw.alternateName, d.alternateName),
    titleSeparator: sep in SEPARATORS ? (sep as SeparatorKey) : d.titleSeparator,
    titleTemplate: template.includes("%title%") ? template : d.titleTemplate,
    descriptionTemplate: str(raw.descriptionTemplate, d.descriptionTemplate),
    organization: {
      name: str(org.name, d.organization.name) || d.organization.name,
      legalName: str(org.legalName, ""),
      logoUrl: str(org.logoUrl, ""),
      description: str(org.description, ""),
      sameAs: toLines(org.sameAs).filter(isHttpUrl),
      phone: str(org.phone, ""),
      email: str(org.email, ""),
      address: str(org.address, ""),
    },
    defaultSocialImage: str(raw.defaultSocialImage, ""),
    twitterSite: str(raw.twitterSite, ""),
    requireFeaturedImage: bool(raw.requireFeaturedImage, d.requireFeaturedImage),
    autoTocMinH2: int(raw.autoTocMinH2, d.autoTocMinH2, 0, 20),
    trashRetentionDays: int(raw.trashRetentionDays, d.trashRetentionDays, 7, 365),
    minWords: int(raw.minWords, d.minWords, 50, 5000),
    trustedDomains: [...new Set(toLines(raw.trustedDomains).map(toDomain).filter(Boolean))],
    brandAliases: toLines(raw.brandAliases),
  };
}

// ── validate (strict, for saves) ─────────────────────────────────────────────
export type ValidationResult =
  | { ok: true; value: GeneralSettings }
  | { ok: false; errors: string[] };

export function validateSettings(input: unknown): ValidationResult {
  const errors: string[] = [];
  const raw = isObj(input) ? input : {};
  const org = isObj(raw.organization) ? raw.organization : {};

  const siteName = str(raw.siteName, "");
  if (!siteName) errors.push("Site name is required.");

  const sep = str(raw.titleSeparator, "");
  if (!(sep in SEPARATORS)) errors.push("Choose a valid title separator.");

  const titleTemplate = str(raw.titleTemplate, "");
  if (!titleTemplate.includes("%title%")) errors.push("The title template must contain %title%.");

  const twitterSite = str(raw.twitterSite, "");
  if (twitterSite && !/^@[A-Za-z0-9_]{1,15}$/.test(twitterSite)) errors.push("X handle must look like @yourbrand.");

  const tocRaw = raw.autoTocMinH2 ?? 0;
  const toc = typeof tocRaw === "number" ? tocRaw : Number(tocRaw);
  if (!Number.isInteger(toc) || toc < 0 || toc > 20) errors.push("Automatic TOC threshold must be a whole number from 0 to 20.");

  const email = str(org.email, "");
  if (email && !isEmail(email)) errors.push("Organization email is not valid.");

  const retention = Number(raw.trashRetentionDays ?? DEFAULT_GENERAL_SETTINGS.trashRetentionDays);
  if (!Number.isInteger(retention) || retention < 7 || retention > 365) errors.push("Trash retention must be 7 to 365 days.");

  const minWords = Number(raw.minWords ?? DEFAULT_GENERAL_SETTINGS.minWords);
  if (!Number.isInteger(minWords) || minWords < 50 || minWords > 5000) errors.push("Minimum words must be 50 to 5000.");

  const logoUrl = str(org.logoUrl, "");
  if (logoUrl && !isUrlOrPath(logoUrl)) errors.push("Logo URL must be a full http(s) URL.");
  const socialImage = str(raw.defaultSocialImage, "");
  if (socialImage && !isUrlOrPath(socialImage)) errors.push("Default social image must be a full http(s) URL.");
  const sameAs = toLines(org.sameAs);
  for (const link of sameAs) {
    if (!isHttpUrl(link)) {
      errors.push("Profile link must be a full http(s) URL.");
      break;
    }
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    value: normalizeSettings({
      ...raw,
      siteName,
      titleSeparator: sep,
      titleTemplate,
      twitterSite,
      autoTocMinH2: toc,
      trashRetentionDays: retention,
      minWords,
      organization: { ...org, email, logoUrl, sameAs },
      defaultSocialImage: socialImage,
    }),
  };
}

// ── templates ────────────────────────────────────────────────────────────────
export interface TemplateVars {
  title: string;
  settings: Pick<GeneralSettings, "siteName" | "titleSeparator">;
}

/** Expands %title% %sep% %sitename% and collapses whitespace. */
export function expandTemplate(template: string, vars: TemplateVars): string {
  return template
    .replace(/%title%/g, vars.title)
    .replace(/%sep%/g, SEPARATORS[vars.settings.titleSeparator] ?? "-")
    .replace(/%sitename%/g, vars.settings.siteName)
    .replace(/\s+/g, " ")
    .trim();
}

/** Manual value wins (its %variables% expanded, as Rank Math does); otherwise the title template. */
export function effectiveTitle(manual: string | null | undefined, postTitle: string, settings: GeneralSettings): string {
  const m = (manual ?? "").trim();
  if (m) return m.includes("%") ? expandTemplate(m, { title: postTitle, settings }) : m;
  return expandTemplate(settings.titleTemplate, { title: postTitle, settings });
}

/**
 * Rank Math order: the saved description; otherwise the description template,
 * where an empty template means Rank Math's default "%excerpt%" = `auto` (the
 * automatic description, see core/rank-math.ts). Without `auto` it stays empty.
 */
export function effectiveDescription(manual: string | null | undefined, postTitle: string, settings: GeneralSettings, auto = ""): string {
  const m = (manual ?? "").trim();
  if (m) return rankMathSavedDescription(m);
  const template = settings.descriptionTemplate.trim() || "%excerpt%";
  if (template === "%excerpt%") return auto;
  const expanded = expandTemplate(template.replace(/%excerpt%/g, auto), { title: postTitle, settings });
  return rankMathSavedDescription(truncate(expanded, 160));
}
