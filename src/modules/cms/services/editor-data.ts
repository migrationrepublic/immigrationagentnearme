import "server-only";
import { SITE_URL } from "@/config/site";
import { canEditPost } from "../core/permissions";
import { emptyPayload } from "../core/payload";
import type { EditorPayload, MediaItem } from "../core/types";
import { db } from "./db";
import type { SeoUser } from "./auth";
import { brokenLinkCount, loadPost, postTypeDefaults, rowToPayload } from "./post-data";
import { getGeneralSettings } from "./settings";
import { listTerms } from "./taxonomy";
import { listAuthors } from "./authors";
import { lockHolder } from "./posts";
import { SeoError } from "./errors";

/** Everything the post editor page needs (spec §7.4). */

export interface EditorData {
  mode: "new" | "edit";
  post: {
    id: string | null;
    status: string;
    postType: string;
    version: number;
    legacyPath: string | null;
    publishedAt: string | null;
    modifiedAt: string | null;
    scheduledAt: string | null;
    createdBy: string | null;
  };
  payload: EditorPayload;
  featured: Pick<MediaItem, "id" | "url" | "alt" | "title" | "width" | "height"> | null;
  categories: Awaited<ReturnType<typeof listTerms>>;
  tags: Awaited<ReturnType<typeof listTerms>>;
  authors: Awaited<ReturnType<typeof listAuthors>>;
  postTypes: { id: string; singular: string; plural: string }[];
  settings: Awaited<ReturnType<typeof getGeneralSettings>>;
  siteUrl: string;
  user: { id: string; roles: string[]; permissions: string[]; name: string };
  brokenLinks: number;
  revisionCount: number;
  lock: Awaited<ReturnType<typeof lockHolder>>;
  canEdit: boolean;
}

export async function loadEditorData(id: string | null, postType: string, user: SeoUser): Promise<EditorData> {
  const [settings, categories, tags, authors, typesRes] = await Promise.all([
    getGeneralSettings(),
    listTerms("category"),
    listTerms("tag"),
    listAuthors({ activeOnly: true }),
    db().from("seo_post_types").select("id, singular, plural").order("menu_order"),
  ]);
  const postTypes = (typesRes.data ?? []) as { id: string; singular: string; plural: string }[];
  const common = { categories, tags, authors, postTypes, settings, siteUrl: SITE_URL, user: { id: user.id, roles: user.roles, permissions: user.permissions, name: user.name } };

  if (!id) {
    const t = await postTypeDefaults(postType);
    const mine = authors.find((a) => a.user_id === user.id) ?? authors[0];
    const payload = { ...emptyPayload(t.id, t.articleType), authorIds: mine ? [mine.id] : [] };
    return {
      mode: "new",
      post: { id: null, status: "draft", postType: t.id, version: 0, legacyPath: null, publishedAt: null, modifiedAt: null, scheduledAt: null, createdBy: user.id },
      payload,
      featured: null,
      ...common,
      brokenLinks: 0,
      revisionCount: 0,
      lock: null,
      canEdit: true,
    };
  }
  const row = await loadPost(id);
  if (row.status === "trashed") throw new SeoError(404, "trashed", "This post does not exist or is in the Trash.");
  const [broken, revs, lock] = await Promise.all([
    brokenLinkCount(id),
    db().from("seo_post_revisions").select("id", { count: "exact", head: true }).eq("post_id", id),
    lockHolder(id, user.id),
  ]);
  return {
    mode: "edit",
    post: { id: row.id, status: row.status, postType: row.post_type, version: row.version, legacyPath: row.legacy_path, publishedAt: row.published_at, modifiedAt: row.modified_at, scheduledAt: row.scheduled_at, createdBy: row.created_by },
    payload: rowToPayload(row),
    featured: row.featured ? { id: row.featured.id, url: row.featured.url, alt: row.featured.alt, title: row.featured.title, width: row.featured.width, height: row.featured.height } : null,
    ...common,
    brokenLinks: broken,
    revisionCount: revs.count ?? 0,
    lock,
    canEdit: canEditPost(user, row),
  };
}
