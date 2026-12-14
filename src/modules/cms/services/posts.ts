import "server-only";
import { SITE_URL } from "@/config/site";
import { blockIssues } from "../core/blocks";
import { canonicalError, coercePayload, emptyPayload } from "../core/payload";
import { can, canEditPost, isAdminRoleUser } from "../core/permissions";
import { computeView, type ComputedView } from "../core/post-view";
import { validateCustomJsonLd } from "../core/schema";
import type { EditorPayload, PostStatus } from "../core/types";
import { db, must, mustFind } from "./db";
import { SeoError } from "./errors";
import { logAudit, type RequestMeta } from "./audit";
import { textHash } from "./crypto";
import { extractImages } from "../core/text";
import type { SeoUser } from "./auth";
import {
  isSlugTaken, keywordUsage, loadPost, makeUniqueSlug, postTypeDefaults, rowToPayload, scoreContextFor, type PostRow,
} from "./post-data";
import { getGeneralSettings } from "./settings";
import { assertValidRemovalTarget, redirectOnSlugChange, removeRedirectsFrom, saveRedirect } from "./redirects";
import { afterContentRemoved, afterContentSave } from "./effects";
import { buildPostHead } from "./seo-head";

/** Post lifecycle and business rules (spec §9). */

const LOCK_STALE_MS = 2 * 60 * 1000;
const audit = (user: SeoUser | null, action: string, postId: string, meta?: RequestMeta, before?: unknown, after?: unknown) =>
  logAudit({ actorId: user?.id ?? null, actorRole: user?.roles.join(",") ?? "system", action, entityType: "post", entityId: postId, beforeState: before, afterState: after, meta });

export const pathOf = (row: Pick<PostRow, "slug" | "legacy_path">) => row.legacy_path ?? `/${row.slug}/`;
const summary = (r: Pick<PostRow, "title" | "slug" | "status" | "version">) => ({ title: r.title, slug: r.slug, status: r.status, version: r.version });

// ── Restricted fields and validation ─────────────────────────────────────────
function applyRestrictions(p: EditorPayload, saved: EditorPayload, user: SeoUser): EditorPayload {
  const out = { ...p };
  if (!can(user, "seo.edit_advanced")) {
    out.robotsIndex = saved.robotsIndex;
    out.robotsFollow = saved.robotsFollow;
    out.canonicalUrl = saved.canonicalUrl;
    out.sitemapInclude = saved.sitemapInclude;
  }
  if (!can(user, "schema.edit_custom")) out.customJsonLd = saved.customJsonLd;
  if (!out.robotsIndex) out.sitemapInclude = false; // noindex forces sitemap exclusion
  return out;
}

const customHtmlSignature = (p: EditorPayload) =>
  JSON.stringify(p.bodyJson.blocks.filter((b) => b.type === "custom_html").map((b) => String(b.data?.html ?? "")));

function validatePayload(p: EditorPayload, saved: EditorPayload, user: SeoUser): unknown {
  const ce = canonicalError(p.canonicalUrl);
  if (ce) throw new SeoError(422, "validation_error", ce);
  if (!isAdminRoleUser(user) && customHtmlSignature(p) !== customHtmlSignature(saved)) {
    throw new SeoError(403, "forbidden", "Only an Admin or SEO Manager can change Custom HTML blocks.");
  }
  const jsonld = validateCustomJsonLd(p.customJsonLd);
  if (!jsonld.ok) throw new SeoError(422, "validation_error", jsonld.error);
  for (const r of p.references) if (!/^https?:\/\//i.test(r.url)) throw new SeoError(422, "validation_error", "Every reference needs a full http(s) URL.");
  if (p.primaryEntity.sameAs && !/^https?:\/\//i.test(p.primaryEntity.sameAs)) throw new SeoError(422, "validation_error", "The entity sameAs must be a full http(s) URL.");
  return jsonld.value;
}

// ── Child rows ───────────────────────────────────────────────────────────────
/** Writes the SEO/social/schema/AEO rows, terms, authors, references and media usage (also used by the WordPress importer). */
export async function writeChildren(postId: string, p: EditorPayload, view: ComputedView, customJsonLd: unknown, featuredId: string | null): Promise<void> {
  const seo = {
    post_id: postId,
    focus_keyword: p.focusKeyword || null,
    additional_keywords: p.additionalKeywords,
    seo_title_raw: p.seoTitleRaw || null,
    seo_title_effective: view.seoTitle,
    seo_title_hash: view.seoTitle ? textHash(view.seoTitle) : null,
    meta_description_raw: p.metaDescriptionRaw || null,
    meta_description_effective: view.metaDescription || null,
    meta_description_hash: view.metaDescription ? textHash(view.metaDescription) : null,
    canonical_url: p.canonicalUrl || null,
    robots_index: p.robotsIndex,
    robots_follow: p.robotsFollow,
    breadcrumb_title: p.breadcrumbTitle || null,
    custom_h1: p.customH1 || null,
    sitemap_include: p.robotsIndex ? p.sitemapInclude : false,
    is_cornerstone: p.isCornerstone,
    // Written only when present, so saving works before migration 20261206000000 is applied.
    ...(p.rankMath ? { rank_math: p.rankMath } : {}),
  };
  const social = {
    post_id: postId,
    use_seo_values: p.useSeoValues,
    og_title: p.ogTitle || null,
    og_description: p.ogDescription || null,
    twitter_card: p.twitterCard,
    twitter_title: p.twitterTitle || null,
    twitter_description: p.twitterDescription || null,
  };
  const schema = { post_id: postId, article_type: p.articleType, faq_enabled: p.faqEnabled, howto_enabled: p.howtoEnabled, custom_jsonld: customJsonLd ?? null };
  const geo = {
    post_id: postId,
    primary_question: p.primaryQuestion || null,
    answer_summary: p.answerSummary || null,
    primary_entity: p.primaryEntity.name ? p.primaryEntity : null,
  };
  must(await db().from("seo_post_seo").upsert(seo, { onConflict: "post_id" }), "save the SEO settings");
  must(await db().from("seo_post_social").upsert(social, { onConflict: "post_id" }), "save the social settings");
  must(await db().from("seo_post_schema").upsert(schema, { onConflict: "post_id" }), "save the schema settings");
  must(await db().from("seo_post_geo_aeo").upsert(geo, { onConflict: "post_id" }), "save the answer-engine settings");

  const replace = async (table: string, rows: Record<string, unknown>[]) => {
    must(await db().from(table).delete().eq("post_id", postId), "save the post");
    if (rows.length) must(await db().from(table).insert(rows), "save the post");
  };
  await replace("seo_post_categories", p.categoryIds.map((category_id) => ({ post_id: postId, category_id })));
  await replace("seo_post_tags", p.tagIds.map((tag_id) => ({ post_id: postId, tag_id })));
  await replace("seo_post_authors", [
    ...p.authorIds.map((author_id, position) => ({ post_id: postId, author_id, position, role: "author" })),
    ...(p.reviewedBy ? [{ post_id: postId, author_id: p.reviewedBy, position: 0, role: "reviewer" }] : []),
  ]);
  await replace(
    "seo_post_references",
    p.references.map((r, position) => ({ post_id: postId, position, title: r.title, url: r.url, publisher: r.publisher ?? null, published_date: r.publishedDate ?? null, note: r.note ?? null }))
  );

  // Media usage, so an image that is on a page cannot be deleted from the library:
  // featured image, image/gallery blocks with a media id, and every <img> in the
  // rendered body (design sections, hero, classic content) matched by URL.
  const usage = new Set<string>();
  if (featuredId) usage.add(`${featuredId}|featured`);
  for (const b of p.bodyJson.blocks) {
    if (b.type === "image" && typeof b.data?.mediaId === "string") usage.add(`${b.data.mediaId}|content`);
    if (b.type === "gallery" && Array.isArray(b.data?.images)) {
      for (const img of b.data.images as { mediaId?: unknown }[]) if (typeof img?.mediaId === "string") usage.add(`${img.mediaId}|content`);
    }
  }
  const srcs = [...new Set(extractImages(view.render.html).map((i) => i.src).filter(Boolean))].slice(0, 500);
  if (srcs.length) {
    const [byUrl, byLegacy] = await Promise.all([db().from("seo_media").select("id").in("url", srcs), db().from("seo_media").select("id").in("legacy_url", srcs)]);
    for (const m of [...(byUrl.data ?? []), ...(byLegacy.data ?? [])] as { id: string }[]) usage.add(`${m.id}|content`);
  }
  must(await db().from("seo_media_usage").delete().eq("entity_type", "post").eq("entity_id", postId), "save media usage");
  const rows = [...usage].map((u) => {
    const [media_id, field] = u.split("|");
    return { media_id, entity_type: "post", entity_id: postId, field };
  }).filter((r) => /^[0-9a-f-]{36}$/i.test(r.media_id));
  if (rows.length) {
    const { error } = await db().from("seo_media_usage").insert(rows);
    if (error) console.error("[cms/posts] media usage write failed:", error);
  }
}

export async function addRevision(postId: string, action: "create" | "update" | "minor_update" | "publish", status: PostStatus, payload: EditorPayload, userId: string | null, scores: unknown = null, source = "editor") {
  const { data } = await db().from("seo_post_revisions").select("revision_no").eq("post_id", postId).order("revision_no", { ascending: false }).limit(1);
  const next = (((data ?? [])[0] as { revision_no: number } | undefined)?.revision_no ?? 0) + 1;
  const { version: _v, minor_update: _m, ...clean } = payload;
  void _v;
  void _m;
  const { error } = await db().from("seo_post_revisions").insert({
    post_id: postId,
    revision_no: next,
    action,
    snapshot: { format: 2, status, payload: clean },
    scores,
    source,
    created_by: userId,
  });
  if (error) console.error("[cms/posts] revision write failed:", error);
}

async function defaultAuthorIds(user: SeoUser): Promise<string[]> {
  const mine = (await db().from("seo_authors").select("id").eq("user_id", user.id).eq("active", true).limit(1)).data as { id: string }[] | null;
  if (mine?.length) return [mine[0].id];
  const first = (await db().from("seo_authors").select("id").eq("active", true).order("created_at").limit(1)).data as { id: string }[] | null;
  return first?.length ? [first[0].id] : [];
}

// ── Locks ────────────────────────────────────────────────────────────────────
export interface LockHolder {
  user_id: string;
  name: string;
  heartbeat_at: string;
}

export async function lockHolder(postId: string, exceptUserId: string): Promise<LockHolder | null> {
  const { data } = await db().from("seo_edit_locks").select("user_id, heartbeat_at, seo_users(name, email)").eq("post_id", postId).maybeSingle();
  const lock = data as { user_id: string; heartbeat_at: string; seo_users: { name: string; email: string } | null } | null;
  if (!lock || lock.user_id === exceptUserId) return null;
  if (Date.now() - Date.parse(lock.heartbeat_at) > LOCK_STALE_MS) return null;
  return { user_id: lock.user_id, heartbeat_at: lock.heartbeat_at, name: lock.seo_users?.name || lock.seo_users?.email || "Another editor" };
}

export async function acquireLock(postId: string, user: SeoUser, takeover: boolean, meta?: RequestMeta) {
  const holder = await lockHolder(postId, user.id);
  if (holder) {
    if (!takeover || !isAdminRoleUser(user)) return { locked: true, holder, canTakeOver: isAdminRoleUser(user) };
    await audit(user, "post.lock_takeover", postId, meta, { holder: holder.user_id }, { holder: user.id });
  }
  const now = new Date().toISOString();
  must(await db().from("seo_edit_locks").upsert({ post_id: postId, user_id: user.id, acquired_at: now, heartbeat_at: now }, { onConflict: "post_id" }), "lock the post");
  return { locked: false, holder: null, canTakeOver: isAdminRoleUser(user) };
}

export async function releaseLock(postId: string, user: SeoUser): Promise<void> {
  await db().from("seo_edit_locks").delete().eq("post_id", postId).eq("user_id", user.id);
}

// ── Create ───────────────────────────────────────────────────────────────────
export async function createPost(raw: unknown, user: SeoUser, meta?: RequestMeta, opts: { source?: string } = {}): Promise<{ id: string; version: number }> {
  const requestedType = typeof (raw as { postType?: unknown })?.postType === "string" ? String((raw as { postType: string }).postType) : "post";
  const type = await postTypeDefaults(requestedType);
  const blank = emptyPayload(type.id, type.articleType);
  let p = coercePayload(raw, blank);
  p.postType = type.id;
  p = applyRestrictions(p, blank, user);
  const customJsonLd = validatePayload(p, blank, user);
  if (!p.authorIds.length) p.authorIds = await defaultAuthorIds(user);
  if (!p.primaryCategoryId || !p.categoryIds.includes(p.primaryCategoryId)) p.primaryCategoryId = p.categoryIds[0] ?? null;
  p.slug = await makeUniqueSlug(p.slug, p.title, null);

  const settings = await getGeneralSettings();
  const ctx = { settings, siteUrl: SITE_URL, legacyPath: null, keywordUsedBefore: await keywordUsage(p.focusKeyword, null), brokenLinkCount: 0, featuredImage: null };
  const view = computeView(p, ctx);
  const inserted = must(
    await db()
      .from("seo_posts")
      .insert({
        post_type: p.postType,
        status: "draft",
        title: p.title,
        slug: p.slug,
        body_json: p.bodyJson,
        body_html: view.render.html,
        excerpt: p.excerpt,
        featured_media_id: p.featuredMediaId,
        featured_alt_override: p.featuredAltOverride,
        featured_caption_override: p.featuredCaptionOverride,
        primary_category_id: p.primaryCategoryId,
        word_count: view.render.wordCount,
        reading_time_min: view.render.readingTimeMin,
        show_updated_date: p.showUpdatedDate,
        created_by: user.id,
      })
      .select("id, version")
      .single(),
    "create the post"
  ) as { id: string; version: number };
  await writeChildren(inserted.id, p, view, customJsonLd, p.featuredMediaId);
  await addRevision(inserted.id, "create", "draft", p, user.id, { total: view.sheet.total }, opts.source ?? "editor");
  await audit(user, opts.source === "duplicate" ? "post.duplicate" : "post.create", inserted.id, meta, undefined, { title: p.title, slug: p.slug, post_type: p.postType });
  await afterContentSave(inserted.id, { published: false });
  return inserted;
}

// ── Update ───────────────────────────────────────────────────────────────────
export async function updatePost(id: string, raw: unknown, user: SeoUser, meta?: RequestMeta): Promise<{ post: { id: string; slug: string; status: string }; version: number }> {
  const row = await loadPost(id);
  if (row.status === "trashed") throw new SeoError(409, "trashed", "Restore this post from the Trash before editing it.");
  if (!canEditPost(user, row)) throw new SeoError(403, "forbidden", "You do not have permission to edit this post.");
  const holder = await lockHolder(id, user.id);
  if (holder) throw new SeoError(423, "locked", `${holder.name} is editing this post right now, so saving is turned off for you.`, { holder });

  const saved = rowToPayload(row);
  const p = applyRestrictions(coercePayload(raw, saved), saved, user);
  p.postType = row.post_type;
  const customJsonLd = validatePayload(p, saved, user);
  if (p.version !== undefined && p.version !== row.version) {
    throw new SeoError(409, "version_conflict", "Someone else updated this post after you opened it.", { current_version: row.version });
  }
  if (!p.primaryCategoryId || !p.categoryIds.includes(p.primaryCategoryId)) p.primaryCategoryId = p.categoryIds[0] ?? null;

  // Slugs: legacy (imported) URLs are fixed; otherwise keep it unique.
  const oldPath = pathOf(row);
  if (row.legacy_path) p.slug = row.slug;
  else if (p.slug !== row.slug) p.slug = await makeUniqueSlug(p.slug, p.title, id);
  const newPath = row.legacy_path ?? `/${p.slug}/`;

  const ctx = await scoreContextFor(row, p);
  const featured = p.featuredMediaId === row.featured_media_id ? ctx.featuredImage : null;
  const view = computeView(p, { ...ctx, featuredImage: featured });
  const now = new Date().toISOString();
  const updated = must(
    await db()
      .from("seo_posts")
      .update({
        title: p.title,
        slug: p.slug,
        body_json: p.bodyJson,
        body_html: view.render.html,
        excerpt: p.excerpt,
        featured_media_id: p.featuredMediaId,
        featured_alt_override: p.featuredAltOverride,
        featured_caption_override: p.featuredCaptionOverride,
        primary_category_id: p.primaryCategoryId,
        word_count: view.render.wordCount,
        reading_time_min: view.render.readingTimeMin,
        show_updated_date: p.showUpdatedDate,
        version: row.version + 1,
        ...(p.minor_update ? {} : { modified_at: now }),
      })
      .eq("id", id)
      .eq("version", row.version)
      .select("id, version, slug, status")
      .maybeSingle(),
    "save the post"
  ) as { id: string; version: number; slug: string; status: string } | null;
  if (!updated) throw new SeoError(409, "version_conflict", "Someone else updated this post after you opened it.", { current_version: row.version + 1 });

  await writeChildren(id, p, view, customJsonLd, p.featuredMediaId);
  if (row.status === "published" && oldPath !== newPath) await redirectOnSlugChange(oldPath, newPath, id, user);
  await addRevision(id, p.minor_update ? "minor_update" : "update", row.status, p, user.id, { total: view.sheet.total });
  await audit(user, "post.update", id, meta, summary(row), { ...summary({ ...row, ...updated, status: updated.status as PostStatus }), title: p.title });
  await afterContentSave(id, { published: row.status === "published", path: newPath });
  return { post: { id, slug: updated.slug, status: updated.status }, version: updated.version };
}

// ── Pre-publish checks ───────────────────────────────────────────────────────
export interface PrepublishIssue {
  code: string;
  message: string;
}
export interface PrepublishResult {
  blocking: PrepublishIssue[];
  warnings: PrepublishIssue[];
  canPublishWithAck: boolean;
}

async function conflictTitle(column: string, value: string | null, postId: string, statusFilter: "published" | "live"): Promise<string | null> {
  if (!value) return null;
  let q = db().from("seo_post_seo").select("post_id, seo_posts!inner(title, status)").neq("post_id", postId).limit(1);
  q = column === "focus_keyword" ? q.ilike(column, value.replace(/[%_\\]/g, (c) => `\\${c}`)) : q.eq(column, value);
  q = statusFilter === "published" ? q.eq("seo_posts.status", "published") : q.neq("seo_posts.status", "trashed");
  const { data } = await q;
  const r = (data ?? [])[0] as unknown as { seo_posts: { title: string } | { title: string }[] } | undefined;
  const t = r ? (Array.isArray(r.seo_posts) ? r.seo_posts[0]?.title : r.seo_posts.title) : null;
  return t ?? null;
}

export async function runPrepublishChecks(row: PostRow): Promise<PrepublishResult> {
  const p = rowToPayload(row);
  const settings = await getGeneralSettings();
  const ctx = await scoreContextFor(row, p, settings);
  const view = computeView(p, ctx);
  const blocking: PrepublishIssue[] = [];
  const warnings: PrepublishIssue[] = [];

  if (!(p.customH1 || p.title).trim()) blocking.push({ code: "title_empty", message: "Add a title before publishing." });
  if (!row.legacy_path && !row.slug.trim()) blocking.push({ code: "slug_empty", message: "Add a permalink (slug) before publishing." });
  for (const i of blockIssues(p.bodyJson.blocks)) {
    (i.blocking ? blocking : warnings).push({ code: i.code, message: i.message });
  }
  const ce = canonicalError(p.canonicalUrl);
  if (ce) blocking.push({ code: "canonical_invalid", message: ce });
  else if (p.canonicalUrl) {
    const u = new URL(p.canonicalUrl);
    const site = new URL(SITE_URL);
    if (u.host.replace(/^www\./, "") === site.host.replace(/^www\./, "")) {
      const own = SITE_URL + pathOf(row);
      if (p.canonicalUrl.replace(/\/$/, "") !== own.replace(/\/$/, "")) {
        const targetPath = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : "/";
        const slug = targetPath.replace(/^\//, "");
        // Values are quoted so commas/brackets in a pasted URL cannot break the filter.
        const quote = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
        const { data } = await db().from("seo_post_list").select("id, status, robots_index").or(`legacy_path.eq.${quote(`${targetPath}/`)},slug.eq.${quote(slug)}`).limit(1);
        const target = (data ?? [])[0] as { status: string; robots_index: boolean } | undefined;
        if (!target || target.status !== "published" || !target.robots_index) {
          blocking.push({ code: "canonical_target_invalid", message: "The canonical URL points to a page on this site that is not published and indexable." });
        } else warnings.push({ code: "canonical_elsewhere", message: "The canonical URL points to another page on this site, so this post will not be indexed itself." });
      }
    } else warnings.push({ code: "canonical_cross_domain", message: "The canonical URL points to another domain." });
  }

  if (view.render.wordCount === 0) warnings.push({ code: "body_empty", message: "The post has no content." });
  if (!row.featured && settings.requireFeaturedImage) warnings.push({ code: "featured_missing", message: "The post has no featured image." });
  else if (row.featured && (row.featured.width ?? 0) > 0 && (row.featured.width ?? 0) < 1200) {
    warnings.push({ code: "featured_small", message: `The featured image is ${row.featured.width}px wide; 1200px or wider is recommended.` });
  }
  if (!p.authorIds.length) warnings.push({ code: "no_author", message: "The post has no author." });
  const dupTitle = await conflictTitle("seo_title_hash", row.seo?.seo_title_hash ?? null, row.id, "published");
  if (dupTitle) warnings.push({ code: "duplicate_title", message: `The SEO title is the same as "${dupTitle}".` });
  const dupDesc = await conflictTitle("meta_description_hash", row.seo?.meta_description_hash ?? null, row.id, "published");
  if (dupDesc) warnings.push({ code: "duplicate_description", message: `The meta description is the same as "${dupDesc}".` });
  const dupKw = await conflictTitle("focus_keyword", p.focusKeyword || null, row.id, "live");
  if (dupKw) warnings.push({ code: "duplicate_keyword", message: `The focus keyword is already used by "${dupKw}".` });
  if (!p.robotsFollow) warnings.push({ code: "nofollow", message: "The post is set to nofollow." });
  try {
    const head = await buildPostHead(row, settings);
    if (head.validation.errors.length) warnings.push({ code: "schema_errors", message: `Structured data has ${head.validation.errors.length} error(s): ${head.validation.errors[0]}` });
    else if (head.validation.warnings.length) warnings.push({ code: "schema_warnings", message: `Structured data has ${head.validation.warnings.length} warning(s): ${head.validation.warnings[0]}` });
  } catch (err) {
    console.error("[cms/posts] schema check failed:", err);
  }
  if (view.sheet.total < 60) warnings.push({ code: "score_low", message: `SEO score is ${view.sheet.total} (Poor). Review the checklist.` });
  if (!p.focusKeyword) warnings.push({ code: "focus_keyword_missing", message: "The focus keyword is missing." });
  if (!view.metaDescription) warnings.push({ code: "meta_description_missing", message: "The meta description is missing." });
  if (!p.robotsIndex) warnings.push({ code: "noindex", message: "The post is set to noindex, so search engines will not index it." });
  const tr = view.sheet.categories.find((c) => c.key === "titleReadability")!;
  const cr = view.sheet.categories.find((c) => c.key === "contentReadability")!;
  const readability = Math.round(((tr.earned + cr.earned) / (tr.max + cr.max)) * 100);
  if (view.render.wordCount > 0 && readability < 50) warnings.push({ code: "readability_low", message: `Readability is low (${readability}/100).` });
  return { blocking, warnings, canPublishWithAck: blocking.length === 0 };
}

// ── Publish / schedule / review / unpublish / trash / restore ───────────────
export async function publishPost(id: string, acknowledgeWarnings: boolean, user: SeoUser, meta?: RequestMeta, opts: { scheduler?: boolean } = {}) {
  const row = await loadPost(id);
  if (row.status === "trashed") throw new SeoError(409, "trashed", "Restore this post from the Trash before publishing it.");
  if (!opts.scheduler && !canEditPost(user, row)) throw new SeoError(403, "forbidden", "You do not have permission to edit this post.");
  const checks = await runPrepublishChecks(row);
  if (checks.blocking.length) {
    throw new SeoError(422, "publish_blocked", "This post cannot be published until the blocking errors are fixed.", { blocking: checks.blocking, warnings: checks.warnings, can_publish_with_ack: false });
  }
  if (checks.warnings.length && !acknowledgeWarnings) {
    throw new SeoError(409, "publish_warnings", "Review the warnings before publishing.", { blocking: [], warnings: checks.warnings, can_publish_with_ack: true });
  }
  const now = new Date().toISOString();
  const late = opts.scheduler && row.scheduled_at ? Date.now() - Date.parse(row.scheduled_at) >= 120_000 : false;
  const updated = must(
    await db()
      .from("seo_posts")
      .update({ status: "published", published_at: row.published_at ?? now, modified_at: now, scheduled_at: null, unpublish_behavior: null, version: row.version + 1 })
      .eq("id", id)
      .eq("version", row.version)
      .select("id, version")
      .maybeSingle(),
    "publish the post"
  );
  if (!updated) throw new SeoError(409, "version_conflict", "Someone else updated this post after you opened it.", { current_version: row.version + 1 });
  await removeRedirectsFrom(pathOf(row)); // a live post owns its URL
  await db().from("seo_url_tombstones").delete().in("path", [pathOf(row), pathOf(row).replace(/\/$/, "")]);
  await addRevision(id, "publish", "published", rowToPayload(row), opts.scheduler ? row.created_by : user.id);
  await db().from("seo_scheduled_jobs").insert({ event_type: "post.published", aggregate_id: id, payload: { path: pathOf(row) }, status: "done" });
  await audit(user, late ? "post.published_late" : "post.publish", id, meta, summary(row), { status: "published", warnings_acknowledged: checks.warnings.length });
  await afterContentSave(id, { published: true, path: pathOf(row) });
  return { status: "published", version: (updated as { version: number }).version, warnings: checks.warnings, acknowledged: checks.warnings.length > 0 };
}

export async function schedulePost(id: string, publishAt: unknown, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  if (row.status === "trashed") throw new SeoError(409, "trashed", "Restore this post from the Trash first.");
  if (!canEditPost(user, row)) throw new SeoError(403, "forbidden", "You do not have permission to edit this post.");
  const when = typeof publishAt === "string" ? Date.parse(publishAt) : NaN;
  if (!Number.isFinite(when) || when < Date.now() + 120_000) {
    throw new SeoError(422, "validation_error", "Scheduled date must be in the future (at least 2 minutes ahead).");
  }
  // A live post must never silently go offline until the scheduled date.
  if (row.status === "published") throw new SeoError(409, "already_published", "This post is already published. Unpublish it first if you want to schedule it.");
  const iso = new Date(when).toISOString();
  must(await db().from("seo_posts").update({ status: "scheduled", scheduled_at: iso, version: row.version + 1 }).eq("id", id), "schedule the post");
  await db().from("seo_scheduled_jobs").update({ status: "done", last_error: "superseded" }).eq("event_type", "post.scheduled_publish").eq("aggregate_id", id).eq("status", "pending");
  must(await db().from("seo_scheduled_jobs").insert({ event_type: "post.scheduled_publish", aggregate_id: id, available_at: iso, payload: { scheduled_at: iso } }), "schedule the post");
  await audit(user, "post.schedule", id, meta, summary(row), { status: "scheduled", scheduled_at: iso });
  return { status: "scheduled", scheduled_at: iso, version: row.version + 1 };
}

export async function submitForReview(id: string, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  if (row.status === "trashed") throw new SeoError(409, "trashed", "Restore this post from the Trash first.");
  if (!canEditPost(user, row)) throw new SeoError(403, "forbidden", "You do not have permission to edit this post.");
  // Submitting a live or scheduled post would take it offline.
  if (row.status === "published" || row.status === "scheduled") {
    throw new SeoError(409, "already_live", "Published and scheduled posts cannot be submitted for review.");
  }
  must(await db().from("seo_posts").update({ status: "pending_review", version: row.version + 1 }).eq("id", id), "submit the post for review");
  await audit(user, "post.submit_review", id, meta, summary(row), { status: "pending_review" });
  return { status: "pending_review", version: row.version + 1 };
}

export async function unpublishPost(id: string, behavior: unknown, target: unknown, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  if (row.status !== "published") throw new SeoError(409, "not_published", "Only a published post can be unpublished.");
  const b = behavior === "404" || behavior === "410" || behavior === "301" ? behavior : null;
  if (!b) throw new SeoError(422, "validation_error", "Choose 404, 410 or 301.");
  let redirectTo: string | null = null;
  if (b === "301") redirectTo = await assertValidRemovalTarget(String(target ?? ""), pathOf(row));
  must(await db().from("seo_posts").update({ status: "unpublished", prior_status: row.status, unpublish_behavior: b, version: row.version + 1 }).eq("id", id), "unpublish the post");
  if (redirectTo) await saveRedirect({ source_path: pathOf(row), target_url: redirectTo, http_code: 301, notes: "Created when the post was unpublished" }, user, meta, { auto: true });
  await audit(user, "post.unpublish", id, meta, summary(row), { status: "unpublished", behavior: b, redirect_target: redirectTo });
  await afterContentRemoved(id, pathOf(row));
  return { status: "unpublished", behavior: b, version: row.version + 1 };
}

export async function trashPost(id: string, behavior: unknown, target: unknown, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  if (row.status === "trashed") return { status: "trashed" };
  if (!canEditPost(user, row) && !can(user, "post.delete")) throw new SeoError(403, "forbidden", "You do not have permission to trash this post.");
  const b = behavior === "301" ? "301" : "410";
  let redirectTo: string | null = null;
  if (b === "301" && row.status === "published") redirectTo = await assertValidRemovalTarget(String(target ?? ""), pathOf(row));
  must(
    await db().from("seo_posts").update({ status: "trashed", prior_status: row.status, trashed_at: new Date().toISOString(), trashed_by: user.id, version: row.version + 1 }).eq("id", id),
    "move the post to the Trash"
  );
  await db().from("seo_edit_locks").delete().eq("post_id", id);
  if (redirectTo) await saveRedirect({ source_path: pathOf(row), target_url: redirectTo, http_code: 301, notes: "Created when the post was trashed" }, user, meta, { auto: true });
  await audit(user, "post.trash", id, meta, summary(row), { status: "trashed", behavior: b, redirect_target: redirectTo });
  await afterContentRemoved(id, pathOf(row));
  return { status: "trashed" };
}

export async function restorePost(id: string, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  if (row.status !== "trashed") throw new SeoError(409, "not_trashed", "Only posts in the Trash can be restored.");
  const prior = (row.prior_status ?? "draft") as PostStatus;
  const status: PostStatus = prior === "published" || prior === "scheduled" ? "unpublished" : prior === "trashed" ? "draft" : prior;
  let slug = row.slug;
  if (!row.legacy_path && (await isSlugTaken(slug, id))) slug = await makeUniqueSlug(slug, row.title, id);
  must(
    await db().from("seo_posts").update({ status, slug, trashed_at: null, trashed_by: null, prior_status: null, unpublish_behavior: status === "unpublished" ? "404" : null, version: row.version + 1 }).eq("id", id),
    "restore the post"
  );
  await audit(user, "post.restore", id, meta, summary(row), { status, slug });
  return { status, slug };
}

export async function duplicatePost(id: string, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  const p = rowToPayload(row);
  const copy = {
    ...p,
    title: `Copy of ${p.title}`.slice(0, 500),
    slug: `${row.slug}-copy`,
    focusKeyword: "",
    additionalKeywords: [],
    seoTitleRaw: "",
    metaDescriptionRaw: "",
    canonicalUrl: "",
    robotsIndex: true,
    robotsFollow: true,
    sitemapInclude: true,
    version: undefined,
  };
  return createPost(copy, user, meta, { source: "duplicate" });
}

async function deleteRow(row: PostRow, user: SeoUser | null, meta?: RequestMeta, action = "post.delete_permanent") {
  if (row.published_at) {
    const { error } = await db()
      .from("seo_url_tombstones")
      .upsert({ path: pathOf(row), former_post_id: row.id, http_code: 410, original_title: row.title, deleted_by: user?.id ?? null }, { onConflict: "path", ignoreDuplicates: true });
    if (error) console.error("[cms/posts] tombstone failed:", error);
  }
  await db().from("seo_media_usage").delete().eq("entity_type", "post").eq("entity_id", row.id);
  must(await db().from("seo_posts").delete().eq("id", row.id), "delete the post");
  await audit(user, action, row.id, meta, summary(row), { deleted: true, tombstone: !!row.published_at });
}

export async function deletePostPermanently(id: string, confirm: unknown, user: SeoUser, meta?: RequestMeta) {
  const row = await loadPost(id);
  if (confirm !== "DELETE" && confirm !== row.title) throw new SeoError(422, "confirmation_required", "Type DELETE to confirm permanent deletion.");
  await deleteRow(row, user, meta);
  await afterContentRemoved(id, pathOf(row));
  return { deleted: true };
}

/** Daily: permanently delete trash older than the retention setting (with tombstones). */
export async function purgeExpiredTrash(): Promise<number> {
  const settings = await getGeneralSettings();
  const cutoff = new Date(Date.now() - settings.trashRetentionDays * 86400000).toISOString();
  const { data } = await db().from("seo_posts").select("id").eq("status", "trashed").lt("trashed_at", cutoff).limit(100);
  let n = 0;
  for (const r of (data ?? []) as { id: string }[]) {
    try {
      await deleteRow(await loadPost(r.id), null, undefined, "post.delete_permanent");
      n++;
    } catch (err) {
      console.error("[cms/posts] purge failed:", r.id, err);
    }
  }
  return n;
}

// ── Revisions and autosave ───────────────────────────────────────────────────
export async function listRevisions(postId: string) {
  const rows = must(
    await db().from("seo_post_revisions").select("id, revision_no, action, created_at, source, seo_users(name, email)").eq("post_id", postId).order("revision_no", { ascending: false }).limit(100),
    "load the revisions"
  ) as unknown as { id: number; revision_no: number; action: string; created_at: string; source: string; seo_users: { name: string; email: string } | null }[];
  return rows.map((r) => ({ id: r.id, revision_no: r.revision_no, action: r.action, created_at: r.created_at, source: r.source, created_by_name: r.seo_users?.name || r.seo_users?.email || "System" }));
}

export async function getRevision(postId: string, no: number) {
  const row = mustFind(await db().from("seo_post_revisions").select("snapshot").eq("post_id", postId).eq("revision_no", no).maybeSingle(), "load the revision", "revision") as { snapshot: { format?: number; payload?: unknown } };
  const restorable = row.snapshot?.format === 2 && !!row.snapshot.payload;
  return { restorable, editorPayload: restorable ? row.snapshot.payload : null };
}

export async function saveAutosave(postId: string, raw: unknown, user: SeoUser) {
  const row = await loadPost(postId);
  if (!canEditPost(user, row)) throw new SeoError(403, "forbidden", "You do not have permission to edit this post.");
  if (await lockHolder(postId, user.id)) throw new SeoError(423, "locked", "Another editor is working on this post.");
  const snapshot = coercePayload(raw, rowToPayload(row));
  const saved_at = new Date().toISOString();
  must(await db().from("seo_post_autosaves").upsert({ post_id: postId, user_id: user.id, snapshot, saved_at }, { onConflict: "post_id,user_id" }), "autosave");
  return { saved_at };
}

export async function getAutosave(postId: string, user: SeoUser) {
  const { data } = await db().from("seo_post_autosaves").select("snapshot, saved_at").eq("post_id", postId).eq("user_id", user.id).maybeSingle();
  return data ?? null;
}

export async function getPostForApi(id: string) {
  const row = await loadPost(id);
  return { post: { id: row.id, status: row.status, post_type: row.post_type, version: row.version, path: pathOf(row), published_at: row.published_at, modified_at: row.modified_at, scheduled_at: row.scheduled_at }, payload: rowToPayload(row) };
}
