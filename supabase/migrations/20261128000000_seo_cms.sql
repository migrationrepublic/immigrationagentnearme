-- ============================================================================
-- SEO Admin CMS — schema, seeds and storage (seo-admin-build-prompt.md §4, §18)
-- ============================================================================
-- Status: NOT YET APPLIED. Apply to a staging project first; production only
-- with approval.
--
-- Idempotent: every statement is `if not exists` / `on conflict do nothing` /
-- `create or replace`, so it can be re-run safely.
--
-- Security model: every seo_* table has RLS enabled with NO policies, and the
-- anon/authenticated roles have no grants. Only the server (service role) reads
-- and writes. The browser never talks to these tables directly.
--
-- Adaptations for Migration Republic (docs/cms/SPEC_ADAPTATIONS.md):
--   * seo_post_types + seo_posts.post_type — the site has many content types
--     (posts, pages, occupations, visa subclasses, …), like WordPress post types.
--   * Slugs are unique across ALL post types: on the live site every post and
--     page shares one root URL namespace (/{slug}/).
--   * seo_media.legacy_url keeps the original /wp-content/uploads/… URL.
--   * seo_posts.parent_id / menu_order for page hierarchy (WordPress pages).
-- ============================================================================

-- ── Shared trigger helpers ───────────────────────────────────────────────────
create or replace function public.seo_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ── Users and roles ──────────────────────────────────────────────────────────
create table if not exists public.seo_roles (
  id          varchar(32) primary key,
  name        text not null,
  description text not null
);

create table if not exists public.seo_permissions (
  id          varchar(64) primary key,
  category    text not null,
  description text not null
);

create table if not exists public.seo_role_permissions (
  role_id       varchar(32) not null references public.seo_roles(id) on delete cascade,
  permission_id varchar(64) not null references public.seo_permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table if not exists public.seo_users (
  id             uuid primary key default gen_random_uuid(),
  email          text not null unique check (email = lower(email)),
  name           text not null default '',
  password_hash  text not null default '!sso-only',
  status         text not null default 'active' check (status in ('active', 'disabled')),
  mfa_enabled    boolean not null default false,
  mfa_secret_enc text,
  failed_logins  integer not null default 0,
  locked_until   timestamptz,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  display_name   text generated always as (name) stored
);

create table if not exists public.seo_user_roles (
  user_id uuid not null references public.seo_users(id) on delete cascade,
  role_id varchar(32) not null references public.seo_roles(id) on delete cascade,
  primary key (user_id, role_id)
);

-- ── Media ────────────────────────────────────────────────────────────────────
create table if not exists public.seo_media (
  id                    uuid primary key default gen_random_uuid(),
  filename              text not null,
  storage_path          text not null unique,
  url                   text not null,
  legacy_url            text unique,               -- original WordPress URL (kept for SEO)
  mime_type             text not null,
  width                 integer,
  height                integer,
  size_bytes            bigint not null default 0,
  checksum_sha256       text,
  title                 text not null default '',
  alt                   text not null default '',
  caption               text not null default '',
  description           text not null default '',
  credit                text,
  license               text,
  focus_x               smallint not null default 50 check (focus_x between 0 and 100),
  focus_y               smallint not null default 50 check (focus_y between 0 and 100),
  is_decorative_default boolean not null default false,
  iptc                  jsonb,
  uploaded_by           uuid references public.seo_users(id) on delete set null,
  wp_id                 bigint unique,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  alt_text              text generated always as (alt) stored,
  file_size             bigint generated always as (size_bytes) stored
);
create index if not exists seo_media_checksum_idx on public.seo_media (checksum_sha256);
create index if not exists seo_media_created_idx on public.seo_media (created_at desc);

create table if not exists public.seo_media_variants (
  id           uuid primary key default gen_random_uuid(),
  media_id     uuid not null references public.seo_media(id) on delete cascade,
  purpose      text not null,
  format       text not null,
  width        integer,
  height       integer,
  size_bytes   bigint,
  storage_path text not null
);

-- Polymorphic usage index; deleting media that is in use is refused by the app.
create table if not exists public.seo_media_usage (
  media_id    uuid not null references public.seo_media(id) on delete cascade,
  entity_type text not null,
  entity_id   uuid not null,
  field       text not null,
  primary key (media_id, entity_type, entity_id, field)
);
create index if not exists seo_media_usage_entity_idx on public.seo_media_usage (entity_type, entity_id);

-- ── Taxonomies and authors ───────────────────────────────────────────────────
create table if not exists public.seo_categories (
  id                uuid primary key default gen_random_uuid(),
  parent_id         uuid references public.seo_categories(id) on delete set null,
  name              text not null,
  slug              text not null unique,
  description       text not null default '',
  seo_title         text,
  meta_description  text,
  robots_index      boolean not null default true,
  canonical_url     text,
  og_image_media_id uuid references public.seo_media(id) on delete set null,
  wp_id             bigint unique,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.seo_tags (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  slug             text not null unique,
  description      text not null default '',
  seo_title        text,
  meta_description text,
  robots_index     boolean,
  wp_id            bigint unique,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.seo_authors (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references public.seo_users(id) on delete set null,
  display_name   text not null,
  slug           text not null unique,
  job_title      text,
  bio_short      text,
  bio_long       text,
  photo_media_id uuid references public.seo_media(id) on delete set null,
  avatar_url     text,
  credentials    jsonb not null default '[]'::jsonb,
  same_as        jsonb not null default '[]'::jsonb,
  expertise      jsonb not null default '[]'::jsonb,
  is_reviewer    boolean not null default false,
  x_handle       text,
  email          text,
  active         boolean not null default true,
  wp_id          bigint unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ── Post types (Migration Republic adaptation) ───────────────────────────────
create table if not exists public.seo_post_types (
  id                   varchar(32) primary key check (id ~ '^[a-z][a-z0-9_]*$'),
  singular             text not null,
  plural               text not null,
  description          text not null default '',
  menu_order           integer not null default 100,
  default_article_type text not null default 'Article'
                       check (default_article_type in ('BlogPosting', 'Article', 'NewsArticle')),
  sitemap_group        text not null default 'page' check (sitemap_group in ('post', 'page')),
  is_builtin           boolean not null default false,
  created_at           timestamptz not null default now()
);

-- ── Posts (one main row plus 1:1 extension tables) ───────────────────────────
create table if not exists public.seo_posts (
  id                        uuid primary key default gen_random_uuid(),
  post_type                 varchar(32) not null default 'post' references public.seo_post_types(id),
  status                    text not null default 'draft'
                            check (status in ('draft', 'pending_review', 'scheduled', 'published', 'unpublished', 'trashed')),
  prior_status              text,
  title                     text not null default '',
  slug                      text not null default ''
                            check (slug = '' or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  body_json                 jsonb not null default '{"blocks":[]}'::jsonb,
  body_html                 text not null default '',
  excerpt                   text not null default '',
  featured_media_id         uuid,
  featured_alt_override     text,
  featured_caption_override text,
  primary_category_id       uuid references public.seo_categories(id) on delete set null,
  parent_id                 uuid references public.seo_posts(id) on delete set null,
  menu_order                integer not null default 0,
  published_at              timestamptz,
  modified_at               timestamptz,
  scheduled_at              timestamptz,
  unpublish_behavior        text check (unpublish_behavior in ('404', '410', '301')),
  trashed_at                timestamptz,
  trashed_by                uuid references public.seo_users(id) on delete set null,
  version                   integer not null default 1,
  word_count                integer not null default 0,
  reading_time_min          integer not null default 0,
  template                  text,
  show_updated_date         boolean not null default false,
  language                  text not null default 'en-US',
  created_by                uuid references public.seo_users(id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  wp_id                     bigint unique,
  legacy_path               text check (legacy_path is null or (legacy_path like '/%')),
  constraint seo_posts_featured_media_id_fkey
    foreign key (featured_media_id) references public.seo_media(id) on delete set null
);
-- One root URL namespace on this site: a slug is unique across every post type
-- (ignoring trashed posts), and a legacy path is unique outright.
create unique index if not exists seo_posts_slug_live_uidx
  on public.seo_posts (slug) where status <> 'trashed' and slug <> '';
create unique index if not exists seo_posts_legacy_path_uidx
  on public.seo_posts (legacy_path) where legacy_path is not null;
create index if not exists seo_posts_status_published_idx on public.seo_posts (status, published_at desc);
create index if not exists seo_posts_status_modified_idx on public.seo_posts (status, modified_at desc);
create index if not exists seo_posts_type_status_idx on public.seo_posts (post_type, status, published_at desc);
create index if not exists seo_posts_created_idx on public.seo_posts (created_at desc);

create table if not exists public.seo_post_seo (
  post_id                    uuid primary key references public.seo_posts(id) on delete cascade,
  focus_keyword              text,
  additional_keywords        jsonb not null default '[]'::jsonb
                             check (jsonb_typeof(additional_keywords) = 'array' and jsonb_array_length(additional_keywords) <= 4),
  seo_title_raw              text,
  seo_title_effective        text,
  seo_title_hash             text,
  meta_description_raw       text,
  meta_description_effective text,
  meta_description_hash      text,
  canonical_url              text,
  robots_index               boolean not null default true,
  robots_follow              boolean not null default true,
  robots_advanced            jsonb not null default
    '{"nosnippet":false,"max_snippet":-1,"max_image_preview":"large","max_video_preview":-1,"noimageindex":false,"notranslate":false,"noarchive":false}'::jsonb,
  breadcrumb_title           text,
  custom_h1                  text,
  sitemap_include            boolean not null default true,
  is_cornerstone             boolean not null default false,
  updated_at                 timestamptz not null default now()
);
create index if not exists seo_post_seo_focus_kw_idx on public.seo_post_seo (lower(focus_keyword));
create index if not exists seo_post_seo_title_hash_idx on public.seo_post_seo (seo_title_hash);
create index if not exists seo_post_seo_desc_hash_idx on public.seo_post_seo (meta_description_hash);

create table if not exists public.seo_post_social (
  post_id                uuid primary key references public.seo_posts(id) on delete cascade,
  use_seo_values         boolean not null default true,
  og_title               text,
  og_description         text,
  og_image_media_id      uuid references public.seo_media(id) on delete set null,
  twitter_card           text not null default 'summary_large_image' check (twitter_card in ('summary', 'summary_large_image')),
  twitter_title          text,
  twitter_description    text,
  twitter_image_media_id uuid references public.seo_media(id) on delete set null
);

create table if not exists public.seo_post_schema (
  post_id              uuid primary key references public.seo_posts(id) on delete cascade,
  article_type         text not null default 'BlogPosting' check (article_type in ('BlogPosting', 'Article', 'NewsArticle')),
  headline_override    text,
  description_override text,
  faq_enabled          boolean not null default true,
  howto_enabled        boolean not null default true,
  custom_jsonld        jsonb,
  custom_mode          text not null default 'add' check (custom_mode in ('add', 'replace')),
  disable_auto         boolean not null default false,
  validation_status    text,
  validation_report    jsonb,
  validated_at         timestamptz
);

create table if not exists public.seo_post_geo_aeo (
  post_id                uuid primary key references public.seo_posts(id) on delete cascade,
  primary_question       text,
  related_questions      jsonb not null default '[]'::jsonb,
  answer_summary         text,
  intent                 text not null default 'informational',
  primary_entity         jsonb,
  secondary_entities     jsonb not null default '[]'::jsonb,
  original_insight       text,
  insight_note           text,
  review_interval_months smallint not null default 12,
  reviewed_at            timestamptz,
  reviewed_by            uuid references public.seo_authors(id) on delete set null
);

create table if not exists public.seo_post_authors (
  post_id   uuid not null references public.seo_posts(id) on delete cascade,
  author_id uuid not null references public.seo_authors(id) on delete cascade,
  position  smallint not null default 0,
  role      text not null default 'author' check (role in ('author', 'reviewer')),
  primary key (post_id, author_id, role)
);
create index if not exists seo_post_authors_author_idx on public.seo_post_authors (author_id);

create table if not exists public.seo_post_categories (
  post_id     uuid not null references public.seo_posts(id) on delete cascade,
  category_id uuid not null references public.seo_categories(id) on delete cascade,
  primary key (post_id, category_id)
);
create index if not exists seo_post_categories_cat_idx on public.seo_post_categories (category_id);

create table if not exists public.seo_post_tags (
  post_id uuid not null references public.seo_posts(id) on delete cascade,
  tag_id  uuid not null references public.seo_tags(id) on delete cascade,
  primary key (post_id, tag_id)
);
create index if not exists seo_post_tags_tag_idx on public.seo_post_tags (tag_id);

create table if not exists public.seo_post_references (
  id              uuid primary key default gen_random_uuid(),
  post_id         uuid not null references public.seo_posts(id) on delete cascade,
  position        smallint not null default 0,
  title           text not null default '',
  url             text not null,
  publisher       text,
  published_date  date,
  accessed_date   date,
  note            text,
  last_status     smallint,
  last_checked_at timestamptz
);
create index if not exists seo_post_references_post_idx on public.seo_post_references (post_id, position);

-- ── Editing support ──────────────────────────────────────────────────────────
create table if not exists public.seo_post_revisions (
  id          bigint generated always as identity primary key,
  post_id     uuid not null references public.seo_posts(id) on delete cascade,
  revision_no integer not null,
  action      text not null check (action in ('create', 'update', 'minor_update', 'publish')),
  snapshot    jsonb not null,
  scores      jsonb,
  source      text not null default 'editor',
  created_by  uuid references public.seo_users(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (post_id, revision_no)
);

create table if not exists public.seo_post_autosaves (
  post_id  uuid not null references public.seo_posts(id) on delete cascade,
  user_id  uuid not null references public.seo_users(id) on delete cascade,
  snapshot jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.seo_edit_locks (
  post_id      uuid primary key references public.seo_posts(id) on delete cascade,
  user_id      uuid not null references public.seo_users(id) on delete cascade,
  acquired_at  timestamptz not null default now(),
  heartbeat_at timestamptz not null default now()
);

-- ── Scoring ──────────────────────────────────────────────────────────────────
create table if not exists public.seo_scoring_config (
  version    integer primary key,
  config     jsonb not null,
  active     boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists seo_scoring_config_one_active
  on public.seo_scoring_config (active) where active;

create table if not exists public.seo_analysis (
  post_id        uuid primary key references public.seo_posts(id) on delete cascade,
  config_version integer,
  overall        smallint,
  basic          smallint,
  additional     smallint,
  readability    smallint,
  technical      smallint,
  geo            smallint,
  aeo            smallint,
  checks         jsonb,
  analyzed_at    timestamptz not null default now()
);
create index if not exists seo_analysis_overall_idx on public.seo_analysis (overall);
create index if not exists seo_analysis_geo_idx on public.seo_analysis (geo);
create index if not exists seo_analysis_aeo_idx on public.seo_analysis (aeo);

-- ── Links, redirects, 404s ───────────────────────────────────────────────────
create table if not exists public.seo_links (
  id                    bigint generated always as identity primary key,
  source_post_id        uuid not null references public.seo_posts(id) on delete cascade,
  target_url            text not null,
  target_url_normalized text not null,
  target_post_id        uuid references public.seo_posts(id) on delete set null,
  is_internal           boolean not null default false,
  anchor_text           text,
  rel                   text,
  position              integer not null default 0,
  last_status           smallint,
  redirect_target       text,
  last_checked_at       timestamptz
);
create index if not exists seo_links_source_idx on public.seo_links (source_post_id);
create index if not exists seo_links_target_idx on public.seo_links (target_post_id);
create index if not exists seo_links_normalized_idx on public.seo_links (target_url_normalized);

create table if not exists public.seo_redirects (
  id             uuid primary key default gen_random_uuid(),
  source_path    text not null unique check (source_path like '/%'),
  match_type     text not null default 'exact' check (match_type in ('exact', 'regex')),
  priority       integer not null default 0,
  target_url     text,
  target_post_id uuid references public.seo_posts(id) on delete set null,
  http_code      smallint not null default 301 check (http_code in (301, 302, 307, 308, 410, 451)),
  active         boolean not null default true,
  auto_created   boolean not null default false,
  hits           bigint not null default 0,
  last_hit_at    timestamptz,
  notes          text,
  created_by     uuid references public.seo_users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint seo_redirects_target_required
    check (http_code in (410, 451) or (target_url is not null and target_url <> ''))
);
create index if not exists seo_redirects_active_source_idx on public.seo_redirects (source_path) where active;

create table if not exists public.seo_url_tombstones (
  path           text primary key check (path like '/%'),
  former_post_id uuid,
  http_code      smallint not null default 410,
  original_title text,
  deleted_by     uuid references public.seo_users(id) on delete set null,
  created_at     timestamptz not null default now()
);

create table if not exists public.seo_not_found_daily (
  path       text not null,
  day        date not null,
  hits       integer not null default 0,
  referrers  jsonb not null default '[]'::jsonb,
  ua_classes jsonb not null default '{}'::jsonb,
  status     text not null default 'new' check (status in ('new', 'ignored', 'redirected')),
  primary key (path, day)
);
create index if not exists seo_not_found_daily_day_idx on public.seo_not_found_daily (day desc);

-- ── Technical SEO and indexing ───────────────────────────────────────────────
create table if not exists public.seo_sitemap_files (
  name         text primary key,
  content      text,
  url_count    integer not null default 0,
  generated_at timestamptz not null default now()
);

create table if not exists public.seo_robots_txt_versions (
  id         uuid primary key default gen_random_uuid(),
  content    text not null,
  created_by uuid references public.seo_users(id) on delete set null,
  created_at timestamptz not null default now(),
  active     boolean not null default false,
  note       text
);
create unique index if not exists seo_robots_txt_one_active
  on public.seo_robots_txt_versions (active) where active;

create table if not exists public.seo_indexing_submissions (
  id               bigint generated always as identity primary key,
  post_id          uuid references public.seo_posts(id) on delete set null,
  url              text not null,
  channel          text not null check (channel in ('gsc_sitemap', 'gsc_manual', 'indexing_api', 'indexnow', 'bing')),
  action           text not null check (action in ('submit', 'update', 'delete', 'inspect')),
  triggered_by     text not null check (triggered_by in ('user', 'event', 'retry')),
  user_id          uuid references public.seo_users(id) on delete set null,
  requested_at     timestamptz not null default now(),
  response_code    smallint,
  response_excerpt text,
  status           text not null default 'queued' check (status in ('queued', 'submitted', 'accepted', 'failed')),
  attempts         smallint not null default 0,
  next_retry_at    timestamptz,
  completed_at     timestamptz
);
create index if not exists seo_indexing_post_idx on public.seo_indexing_submissions (post_id, requested_at desc);

create table if not exists public.seo_index_inspections (
  id               bigint generated always as identity primary key,
  post_id          uuid not null references public.seo_posts(id) on delete cascade,
  url              text not null,
  inspected_at     timestamptz not null default now(),
  verdict          text,
  coverage_state   text,
  indexing_state   text,
  robots_txt_state text,
  page_fetch_state text,
  last_crawl_time  timestamptz,
  google_canonical text,
  user_canonical   text,
  rich_results     jsonb,
  inspection_link  text,
  raw              jsonb
);
create index if not exists seo_index_inspections_post_idx on public.seo_index_inspections (post_id, inspected_at desc);

create table if not exists public.seo_search_performance_daily (
  post_id     uuid not null references public.seo_posts(id) on delete cascade,
  date        date not null,
  clicks      integer not null default 0,
  impressions integer not null default 0,
  ctr         numeric(6,4),
  position    numeric(7,2),
  primary key (post_id, date)
);

create table if not exists public.seo_search_queries_28d (
  id           bigint generated always as identity primary key,
  post_id      uuid not null references public.seo_posts(id) on delete cascade,
  query        text not null,
  clicks       integer not null default 0,
  impressions  integer not null default 0,
  position     numeric(7,2),
  refreshed_at timestamptz not null default now()
);
create index if not exists seo_search_queries_post_idx on public.seo_search_queries_28d (post_id);

create table if not exists public.seo_live_verifications (
  post_id    uuid primary key references public.seo_posts(id) on delete cascade,
  due_at     timestamptz not null default now(),
  checked_at timestamptz,
  ok         boolean,
  problems   jsonb
);

-- ── Settings, credentials, audit, jobs ───────────────────────────────────────
create table if not exists public.seo_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references public.seo_users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.seo_settings_history (
  id         bigint generated always as identity primary key,
  key        text not null,
  value      jsonb not null,
  changed_by uuid references public.seo_users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists seo_settings_history_key_idx on public.seo_settings_history (key, changed_at desc);

create table if not exists public.seo_integration_credentials (
  id                text primary key,
  provider          text not null,
  encrypted_payload text not null,
  scopes            text,
  status            text not null default 'active',
  created_by        uuid references public.seo_users(id) on delete set null,
  created_at        timestamptz not null default now(),
  rotated_at        timestamptz,
  last_used_at      timestamptz
);

create table if not exists public.seo_audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,            -- no FK: the record must survive the user
  actor_role  text,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  ip_hash     text,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index if not exists seo_audit_logs_entity_idx on public.seo_audit_logs (entity_type, entity_id);
create index if not exists seo_audit_logs_created_idx on public.seo_audit_logs (created_at desc);
create index if not exists seo_audit_logs_action_idx on public.seo_audit_logs (action);

create table if not exists public.seo_scheduled_jobs (
  id           bigint generated always as identity primary key,
  event_type   text not null,
  aggregate_id text,
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts     smallint not null default 0,
  available_at timestamptz not null default now(),
  last_error   text,
  created_at   timestamptz not null default now()
);
create index if not exists seo_scheduled_jobs_due_idx on public.seo_scheduled_jobs (status, available_at);

-- ── WordPress migration archive ──────────────────────────────────────────────
create table if not exists public.seo_wp_post_source (
  wp_id         bigint primary key,
  post_id       uuid references public.seo_posts(id) on delete set null,
  raw_post      jsonb not null,
  rankmath_head text,
  imported_at   timestamptz not null default now()
);

create table if not exists public.seo_wp_migration_log (
  id         bigint generated always as identity primary key,
  run_id     text not null,
  level      text not null default 'info',
  message    text not null,
  created_at timestamptz not null default now()
);

-- ── updated_at triggers ──────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['seo_users','seo_media','seo_categories','seo_tags','seo_authors',
                           'seo_posts','seo_post_seo','seo_redirects']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.seo_set_updated_at()',
                   t || '_updated_at', t);
  end loop;
end;
$$;

-- ── Append-only audit log ────────────────────────────────────────────────────
create or replace function public.seo_audit_logs_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'seo_audit_logs is append-only: % is not allowed', tg_op;
end;
$$;

drop trigger if exists seo_audit_logs_no_update on public.seo_audit_logs;
create trigger seo_audit_logs_no_update
  before update or delete on public.seo_audit_logs
  for each row execute function public.seo_audit_logs_immutable();

drop trigger if exists seo_audit_logs_no_truncate on public.seo_audit_logs;
create trigger seo_audit_logs_no_truncate
  before truncate on public.seo_audit_logs
  for each statement execute function public.seo_audit_logs_immutable();

-- ── Functions ────────────────────────────────────────────────────────────────
-- Claims the next due job atomically (safe with concurrent workers).
create or replace function public.seo_claim_job()
returns setof public.seo_scheduled_jobs
language sql
set search_path = public
as $$
  update public.seo_scheduled_jobs
     set status = 'processing', attempts = attempts + 1
   where id = (
     select id from public.seo_scheduled_jobs
      where status = 'pending' and available_at <= now()
      order by available_at, id
      for update skip locked
      limit 1
   )
  returning *;
$$;

create or replace function public.seo_redirect_hit(p_id uuid)
returns void
language sql
set search_path = public
as $$
  update public.seo_redirects set hits = hits + 1, last_hit_at = now() where id = p_id;
$$;

-- Upserts the daily 404 row: counts hits, keeps up to 10 distinct referrers and
-- counts hits per user-agent class.
create or replace function public.seo_log_404(p_path text, p_referrer text, p_ua_class text)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_path text := left(coalesce(p_path, '/'), 2048);
  v_ref  text := nullif(left(coalesce(p_referrer, ''), 2048), '');
  v_ua   text := coalesce(nullif(p_ua_class, ''), 'other');
begin
  insert into public.seo_not_found_daily as d (path, day, hits, referrers, ua_classes)
  values (v_path, current_date, 1,
          case when v_ref is null then '[]'::jsonb else jsonb_build_array(v_ref) end,
          jsonb_build_object(v_ua, 1))
  on conflict (path, day) do update
     set hits = d.hits + 1,
         referrers = case
           when v_ref is null or d.referrers ? v_ref or jsonb_array_length(d.referrers) >= 10 then d.referrers
           else d.referrers || jsonb_build_array(v_ref)
         end,
         ua_classes = jsonb_set(d.ua_classes, array[v_ua],
                                to_jsonb(coalesce((d.ua_classes ->> v_ua)::int, 0) + 1));
end;
$$;

-- ── Post list view ───────────────────────────────────────────────────────────
create or replace view public.seo_post_list with (security_invoker = true) as
select
  p.id, p.post_type, p.status, p.title, p.slug, p.legacy_path, p.excerpt,
  p.created_at, p.created_by, p.published_at, p.modified_at, p.scheduled_at,
  p.featured_media_id, p.primary_category_id,
  to_char(coalesce(p.published_at, p.created_at), 'YYYY-MM') as month,
  s.focus_keyword,
  s.meta_description_raw,
  coalesce(s.robots_index, true)     as robots_index,
  coalesce(s.sitemap_include, true)  as sitemap_include,
  coalesce(s.is_cornerstone, false)  as is_cornerstone,
  coalesce(sc.article_type, 'BlogPosting') as article_type,
  a.overall        as seo_score,
  a.config_version as score_version,
  (select count(*) from public.seo_links l
    where l.source_post_id = p.id and l.is_internal)      as links_internal,
  (select count(*) from public.seo_links l
    where l.source_post_id = p.id and not l.is_internal)  as links_external,
  (select count(distinct l.source_post_id) from public.seo_links l
     join public.seo_posts sp on sp.id = l.source_post_id
    where l.target_post_id = p.id and sp.status = 'published' and l.source_post_id <> p.id) as links_incoming
from public.seo_posts p
left join public.seo_post_seo    s  on s.post_id  = p.id
left join public.seo_post_schema sc on sc.post_id = p.id
left join public.seo_analysis    a  on a.post_id  = p.id;

-- ── Lock everything down: server (service role) only ─────────────────────────
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and tablename like 'seo\_%' loop
    execute format('alter table public.%I enable row level security', r.tablename);
    execute format('revoke all on table public.%I from anon, authenticated', r.tablename);
    execute format('grant all on table public.%I to service_role', r.tablename);
  end loop;
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'S' and c.relname like 'seo\_%' loop
    execute format('revoke all on sequence public.%I from anon, authenticated', r.relname);
    execute format('grant usage, select on sequence public.%I to service_role', r.relname);
  end loop;
end;
$$;

revoke all on public.seo_post_list from anon, authenticated;
grant select on public.seo_post_list to service_role;

revoke execute on function public.seo_claim_job() from public, anon, authenticated;
revoke execute on function public.seo_redirect_hit(uuid) from public, anon, authenticated;
revoke execute on function public.seo_log_404(text, text, text) from public, anon, authenticated;
revoke execute on function public.seo_set_updated_at() from public, anon, authenticated;
revoke execute on function public.seo_audit_logs_immutable() from public, anon, authenticated;
grant execute on function public.seo_claim_job() to service_role;
grant execute on function public.seo_redirect_hit(uuid) to service_role;
grant execute on function public.seo_log_404(text, text, text) to service_role;

-- ============================================================================
-- Seeds
-- ============================================================================

-- Roles (§3.4) — help text is shown on the Users screen.
insert into public.seo_roles (id, name, description) values
  ('super_admin', 'Super Admin',  'Everything, including integrations and permalinks'),
  ('admin',       'Admin',        'Posts, SEO, redirects, media and users (not robots.txt or integrations)'),
  ('seo_manager', 'SEO Manager',  'All SEO, schema, redirects and robots.txt'),
  ('editor',      'Editor',       'Write, publish and manage content'),
  ('author',      'Author',       'Write own drafts and submit for review')
on conflict (id) do nothing;

insert into public.seo_permissions (id, category, description) values
  ('post.read',             'posts',     'View posts in SEO Admin'),
  ('post.create',           'posts',     'Create posts'),
  ('post.edit',             'posts',     'Edit own drafts and pending posts'),
  ('post.edit_any',         'posts',     'Edit any post'),
  ('post.publish',          'posts',     'Publish, schedule and unpublish posts'),
  ('post.delete',           'posts',     'Move posts to the Trash and restore them'),
  ('post.delete_permanent', 'posts',     'Delete posts permanently'),
  ('seo.edit',              'seo',       'Edit SEO title, description and keywords'),
  ('seo.edit_advanced',     'seo',       'Edit robots meta and canonical URLs'),
  ('seo.reports',           'seo',       'View SEO reports'),
  ('robots.edit',           'technical', 'Edit robots.txt'),
  ('redirects.edit',        'technical', 'Manage redirects'),
  ('sitemaps.manage',       'technical', 'Manage sitemaps and rebuild the link index'),
  ('indexing.submit',       'technical', 'Request indexing'),
  ('gsc.connect',           'technical', 'Connect Google Search Console and IndexNow'),
  ('schema.edit',           'schema',    'Edit schema options'),
  ('schema.edit_custom',    'schema',    'Edit custom JSON-LD'),
  ('taxonomy.manage',       'content',   'Manage categories and tags'),
  ('authors.manage',        'content',   'Manage author profiles'),
  ('media.upload',          'media',     'Upload media'),
  ('media.edit',            'media',     'Edit media details'),
  ('media.delete',          'media',     'Delete media'),
  ('settings.seo_global',   'settings',  'Edit site-wide SEO settings'),
  ('settings.permalinks',   'settings',  'Edit permalinks and run imports'),
  ('users.manage',          'users',     'Manage users and roles'),
  ('audit.read',            'users',     'Read the audit log')
on conflict (id) do nothing;

-- Permission matrix (§3.4). Must match src/modules/cms/core/permissions.ts —
-- tests/cms/migration.test.ts compares them.
insert into public.seo_role_permissions (role_id, permission_id)
select r.role_id, m.permission_id
from (values
  ('post.read',             array['super_admin','admin','seo_manager','editor','author']),
  ('post.create',           array['super_admin','admin','seo_manager','editor','author']),
  ('post.edit',             array['super_admin','admin','seo_manager','editor','author']),
  ('post.edit_any',         array['super_admin','admin','seo_manager','editor']),
  ('post.publish',          array['super_admin','admin','seo_manager','editor']),
  ('post.delete',           array['super_admin','admin','editor']),
  ('post.delete_permanent', array['super_admin','admin']),
  ('seo.edit',              array['super_admin','admin','seo_manager','editor','author']),
  ('seo.edit_advanced',     array['super_admin','admin','seo_manager']),
  ('seo.reports',           array['super_admin','admin','seo_manager','editor']),
  ('robots.edit',           array['super_admin','seo_manager']),
  ('redirects.edit',        array['super_admin','admin','seo_manager']),
  ('sitemaps.manage',       array['super_admin','admin','seo_manager']),
  ('indexing.submit',       array['super_admin','admin','seo_manager','editor']),
  ('gsc.connect',           array['super_admin']),
  ('schema.edit',           array['super_admin','admin','seo_manager','editor']),
  ('schema.edit_custom',    array['super_admin','admin','seo_manager']),
  ('taxonomy.manage',       array['super_admin','admin','seo_manager','editor']),
  ('authors.manage',        array['super_admin','admin','seo_manager']),
  ('media.upload',          array['super_admin','admin','seo_manager','editor','author']),
  ('media.edit',            array['super_admin','admin','seo_manager','editor']),
  ('media.delete',          array['super_admin','admin','editor']),
  ('settings.seo_global',   array['super_admin','admin','seo_manager']),
  ('settings.permalinks',   array['super_admin']),
  ('users.manage',          array['super_admin','admin']),
  ('audit.read',            array['super_admin','admin','seo_manager'])
) as m(permission_id, roles)
cross join lateral unnest(m.roles) as r(role_id)
on conflict do nothing;

-- Post types. Everything except blog posts lives in the page sitemaps on the
-- live site, so sitemap_group keeps the existing sitemap structure.
insert into public.seo_post_types (id, singular, plural, menu_order, default_article_type, sitemap_group, is_builtin) values
  ('post',          'Post',             'Posts',              10, 'BlogPosting', 'post', true),
  ('page',          'Page',             'Pages',              20, 'Article',     'page', true),
  ('occupation',    'Skill Occupation', 'Skill Occupations',  30, 'Article',     'page', false),
  ('visa_subclass', 'Visa Subclass',    'Visa Subclasses',    40, 'Article',     'page', false),
  ('appeal_review', 'Appeal & Review',  'Appeal & Review',    50, 'Article',     'page', false),
  ('success_story', 'Success Story',    'Success Stories',    60, 'Article',     'page', false),
  ('visa_solution', 'Visa Solution',    'Visa Solutions',     70, 'Article',     'page', false),
  ('city_page',     'City Page',        'City Pages',         80, 'Article',     'page', false)
on conflict (id) do nothing;

-- Settings (§18). Title parity: the live Rank Math titles are
-- "{title} - Migration and Visa Solutions - Registered Migration Agents".
insert into public.seo_settings (key, value) values
  ('general', '{
     "siteName": "Migration Republic",
     "alternateName": "Migration and Visa Solutions - Registered Migration Agents",
     "titleSeparator": "hyphen",
     "titleTemplate": "%title% %sep% Migration and Visa Solutions - Registered Migration Agents",
     "descriptionTemplate": "",
     "organization": {
       "name": "Migration Republic", "legalName": "", "logoUrl": "", "description": "",
       "sameAs": [], "phone": "+61 435 321 219", "email": "info@migrationrepublic.com.au",
       "address": "470 St Kilda Road, Melbourne, VIC 3004"
     },
     "defaultSocialImage": "", "twitterSite": "", "requireFeaturedImage": true,
     "autoTocMinH2": 0, "trashRetentionDays": 30, "minWords": 300,
     "trustedDomains": ["immi.homeaffairs.gov.au", "legislation.gov.au", "art.gov.au"],
     "brandAliases": ["Migration Republic"]
   }'::jsonb),
  ('indexing', '{"indexnowEnabled": false}'::jsonb),
  ('llms', '{"enabled": false, "content": "", "gscGenerativeSetting": "not_recorded", "recordedAt": null}'::jsonb)
on conflict (key) do nothing;

-- Scoring config v1 (§8.3).
insert into public.seo_scoring_config (version, config, active) values
  (1, '{
     "weights": {"basic": 40, "additional": 25, "readability": 20, "technical": 15},
     "thresholds": {
       "wordCount": {"good": 800, "min": 300},
       "keywordDensity": {"min": 0.5, "max": 2.5, "stuffing": 3.0},
       "fleschReadingEase": {"good": 60, "ok": 40},
       "avgSentenceLength": {"good": 20, "ok": 25},
       "longSentenceRatioMax": 25,
       "paragraphMaxWords": 150,
       "passiveVoiceMax": 10
     }
   }'::jsonb, true)
on conflict (version) do nothing;

-- robots.txt (§12.2): the live site's rules carried over verbatim, plus the
-- private areas of this application.
insert into public.seo_robots_txt_versions (content, active, note)
select $robots$User-Agent: *
Disallow: /wp-admin/
Allow: /wp-admin/admin-ajax.php
Disallow: /admin/
Disallow: /seo-admin/
Disallow: /api/
Disallow: /preview/
Disallow: /sign/

Sitemap: https://immigrationagentnearme.com/sitemap_index.xml
$robots$, true, 'Initial version: live WordPress/Rank Math rules + private application paths'
where not exists (select 1 from public.seo_robots_txt_versions);

-- Public media bucket (files under YYYY/MM/). Writes go through the server only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seo-media', 'seo-media', true, 15728640,
        array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'])
on conflict (id) do nothing;
