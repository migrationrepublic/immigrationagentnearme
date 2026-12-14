import type { GeneralSettings } from "@/modules/cms/core/settings";
import type { EditorPayload } from "@/modules/cms/core/types";

/** What the editor page passes to PostEditor (mirrors services/editor-data.ts). */

export interface TermLite {
  id: string;
  name: string;
  slug: string;
  parent_id?: string | null;
  count: number;
}

export interface AuthorLite {
  id: string;
  display_name: string;
  slug: string;
  active: boolean;
  user_id: string | null;
}

export interface FeaturedLite {
  id: string;
  url: string;
  alt: string;
  title: string;
  width: number | null;
  height: number | null;
}

export interface EditorPostState {
  id: string | null;
  status: string;
  postType: string;
  version: number;
  legacyPath: string | null;
  publishedAt: string | null;
  modifiedAt: string | null;
  scheduledAt: string | null;
  createdBy: string | null;
}

export interface EditorInit {
  mode: "new" | "edit";
  post: EditorPostState;
  payload: EditorPayload;
  featured: FeaturedLite | null;
  categories: TermLite[];
  tags: TermLite[];
  authors: AuthorLite[];
  postTypes: { id: string; singular: string; plural: string }[];
  settings: GeneralSettings;
  siteUrl: string;
  user: { id: string; roles: string[]; permissions: string[]; name: string };
  brokenLinks: number;
  revisionCount: number;
  lock: { user_id: string; name: string; heartbeat_at: string } | null;
  canEdit: boolean;
}

export type SetPayload = (patch: Partial<EditorPayload> | ((p: EditorPayload) => Partial<EditorPayload>)) => void;

export const ADMIN_ROLE_IDS = ["super_admin", "admin", "seo_manager"];
export const isAdminRole = (roles: string[]) => roles.some((r) => ADMIN_ROLE_IDS.includes(r));
