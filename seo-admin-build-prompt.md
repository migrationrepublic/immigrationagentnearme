# Build prompt: "SEO Admin", a WordPress-style blog CMS with Rank Math-style SEO, GEO and AEO tooling

> Give this whole document to a coding agent. It describes one self-contained product: the **SEO Admin** panel at `/seo-admin`, its APIs, database, background jobs, the public blog it controls, and the optional migration from a headless WordPress. It is written from the working build on bshsolutions.net (Nov 2026): every rule below is something that site actually does. Build exactly what is described. Where a value is wrapped in `{{…}}`, take it from the target project.

**Revision 2 (2026-11-28).** Changed from the first draft, based on the live build:
- **Platform:** Supabase (Postgres + Auth + Storage), not a raw `pg` pool.
- **Login:** single sign-on with the site's existing admin login is the default.
- **Media:** WordPress media modal; alt text optional with no warnings anywhere.
- **Focus keywords:** up to 5, with Rank Math's combined density, the first-half title rule, and the featured image counted as post media.
- **Migration:** WordPress migration, an SEO parity profile and a zero-diff gate.
- **Fixes:** a Tailwind class collision and a build-cache problem.

---

## 0. How to use this prompt (instructions to the coding agent)

1. Read the whole document before writing code. Sections 5–7 define the look and the screens; sections 8–16 define the rules; section 21 is the migration from WordPress; section 22 lists traps that already cost time once. All are required.
2. Placeholders:
   - `{{SITE_URL}}`: public origin without a trailing slash, for example `https://example.com`. Keep it in one constant (for example `lib/site.ts`) and never hard-code a domain anywhere else.
   - `{{SITE_NAME}}`: fallback display name. The real name is edited in **Settings** and stored in the database.
   - `{{EDITORIAL_AUTHOR}}`: display name of the shared byline (for example "BSH Solutions Editorial Team"). Its author slug is always `editorial-team`.
3. **Reference stack (as built):**
   - **App:** Next.js 16 App Router + React 19 + TypeScript strict.
   - **Supabase:**
     - Postgres through `@supabase/supabase-js` with the service-role key, on the server only.
     - Supabase Auth for sign-in.
     - Supabase Storage for media.
   - **File layout (no `src/` folder):**
     - admin UI: `app/seo-admin/`
     - admin components: `components/seo-admin/`
     - server services: `lib/seo-system/`
     - REST API: `app/api/v1/`
     - stylesheet: `app/seo-admin/seo-admin.css`
     - public blog: `app/blog/` + `components/blog/`

   If the target project is not on Supabase, keep the same service functions and swap the data layer: one module (`db.ts`) is the only place that talks to the database.
4. **Next.js 16 specifics (read `node_modules/next/dist/docs/` first):**
   - Middleware is `proxy.ts`.
   - `params` and `searchParams` are Promises.
   - Use `revalidateTag(tag, "max")`; the one-argument form is deprecated.
   - `after()` from `next/server` works in pages, route handlers and the proxy.
   - Calling `headers()` inside an ISR page makes the whole route dynamic.
5. The panel must look and behave like **WordPress admin (wp-admin) with Rank Math**:
   - same layout, density and wording style;
   - row actions on hover; "Bulk actions + Apply"; view counts like "All (12) | Published (9) | Drafts (3)";
   - postboxes with move and collapse arrows; the Publish box; Visual/Code editor tabs;
   - Rank Math's General/Advanced/Schema/Social tabs and its Preview Snippet Editor side panel;
   - the WordPress media modal.
6. Keep the panel isolated:
   - Scope every admin style under `.sa-root`.
   - Exclude `/seo-admin` from the public site's header, footer, chat and popups.
   - Neutralise the public site's global CSS inside the admin.
   - **Never use a bare CSS class name that is also a Tailwind utility** (see section 22).
7. Production quality:
   - TypeScript strict, no hydration errors.
   - Server-side permission checks on every API route.
   - Plain-language error messages.
   - Every state-changing action is audited.

---

## 1. Product principles (apply everywhere)

1. **Honesty about search engines.** A submission is a hint. Never show "Indexed" unless Google's URL Inspection returned PASS. Every indexing screen says that submitting does not guarantee crawling, indexing, rich results or rankings. IndexNow is labelled "not used by Google".
2. **Manual values always win.** Templates (title template, description template) are only fallbacks for posts without a manual value. Changing a template never edits a manual value.
3. **No silent changes.** Anything that changes many things at once shows a preview of what will change and needs explicit confirmation. That covers bulk actions, settings that alter many titles, robots.txt and permanent delete. Dangerous ones need a typed word (`DELETE`, `CONFIRM`).
4. **Everything is audited.** Content, SEO, redirect, robots, settings, user, integration and login changes write an append-only audit row with before/after (secrets redacted).
5. **Real HTTP semantics.** Removed URLs answer `410 Gone` or `301`, not soft 404s. Redirects are single-hop, never chains or loops.
6. **A failure in a side effect never fails the main action.** Sitemap pings, IndexNow, live verification, link checks, revalidation and scoring are best-effort and logged.
7. **WordPress familiarity.** Labels, layout and flows copy WordPress/Rank Math so an existing WordPress editor needs no training.
8. **Alt text is the SEO person's choice.** Nothing requires it and nothing warns about a missing alt: not uploads, not editors, not the pre-publish checks, not the featured image box. Alt text is still edited in the media details and used when present. The one exception is Rank Math's own scoring check "keyword in image alt" (8.1, a2), which only affects the score.
9. **Migrations change nothing in search.** When content moves in from another CMS, every public URL, title, description, canonical, robots tag, social card and structured-data field stays identical; image URLs are the only exception (section 21).

---

## 2. Architecture

```
app/
  seo-admin/                   Admin UI (App Router pages)
    layout.tsx                 Session gate + WordPress chrome (force-dynamic)
    seo-admin.css              The whole admin stylesheet, scoped under .sa-root
    login/page.tsx (+layout)   WordPress-look login (signs in with the host's auth)
    page.tsx                   Dashboard
    blog/page.tsx              Posts list
    blog/new/page.tsx          Add post (editor)
    blog/[id]/page.tsx         Edit post (editor)
    blog/categories|tags|authors/page.tsx
    media/page.tsx
    seo/reports|redirects|robots|indexing|integrations|settings|users|audit-log/page.tsx
  api/v1/...                   REST API (section 17)
  api/v1/indexnow-key/[key]    IndexNow key file (reached through a rewrite)
  api/cron/seo-scheduler/      Cron endpoint (section 15)
  blog/page.tsx                Blog index (page 1)
  blog/page/[page]/page.tsx    Pagination /blog/page/N
  blog/[slug]/page.tsx         Post
  blog/category|tag|author/[slug]/page.tsx  Archives
  blog/feed/route.ts           RSS 2.0
  preview/[id]/page.tsx        Draft preview (noindex, signed-in only)
  robots.txt/route.ts          Active robots.txt version (replaces app/robots.ts)
  sitemap.ts                   Classic /sitemap.xml (pages + posts)
  sitemap_index.xml/ post-sitemap1.xml/ pages-sitemap.xml/ category-sitemap.xml/
  tag-sitemap.xml/ author-sitemap.xml/  Rank Math-style sitemap set (route handlers)
  llms.txt/route.ts            Optional llms.txt
components/seo-admin/
  SeoAdminChrome, ui (Notice, StatusNotice, PageHeader, Postbox, Modal, ConfirmModal,
  ScoreBadge, Help, useBoxOrder, Loading), Gate (server permission gate), api-client,
  BulkToolbar, PostRowActions, MediaLibrary (MediaBrowser + MediaFrame), MediaPicker
  (re-export of MediaFrame), IndexingPanel, paste-clean,
  editor/ PostEditor, ClassicEditor, BlockEditor, RankMathBox, SnippetEditor,
          SidebarBoxes, PostWorkflow,
  screens/ Taxonomy, Authors, Media, Reports, Redirects, Robots, Indexing,
           Integrations, Settings, Users, AuditLog
components/blog/
  BlogIndex, PostGrid (+BlogPagination), PostArticle, ArchivePage, RelatedReading, BlogCta
lib/seo-system/
  pure, browser-safe: site-config, permissions, settings-defaults, sanitizer, blocks,
    html-utils, rankmath-checks, seo-score, analysis, schema, robots-rules, head, types, text
  server-only (first line throws if window exists): db, auth, api, audit, crypto,
    settings, posts, post-list, prepublish, scoring-store, effects, links, redirects,
    taxonomy, media, sitemaps, robots-store, indexing, gsc, jobs, dashboard, users,
    public-blog, editor-data, proxy-routing
  __tests__/                   node:test suites (npm run test:seo)
lib/sitemap-static.ts          Every non-blog public path (shared by both sitemaps)
proxy.ts                       Session refresh, admin gate, preview headers, redirects/410
supabase/migrations/NNNN_seo_cms.sql
```

- **Data layer:** `db()` returns one service-role Supabase client kept on `globalThis`.
- **Unwrapping results:** `must(result, what)` returns the data or turns a database error into a plain `SeoError`. A missing table becomes "Run the SEO migration…"; a unique violation becomes 409 "That value is already in use."
- **Services** are plain async functions.
- **API routes** use one wrapper, `handler(permission, fn)` from `lib/seo-system/api.ts`. It authenticates, checks CSRF and permission, runs the service, and maps errors to `{ error: 'snake_code', message: 'Plain sentence.', ...extra }` with the error's status.
- **Error type:** `SeoError(status, code, message, extra)`. Use `extra` for `blocking`, `warnings`, `current_version`, `impact`, `needsConfirmation`.

---

## 3. Authentication, sessions and roles

### 3.1 Login (single sign-on mode, the default)

The SEO panel trusts the host site's existing admin login (Supabase Auth). There is no separate password store.

- **Login page** (`/seo-admin/login`, WordPress look, 7.1): calls `supabase.auth.signInWithPassword` and, on success, goes to `next` (only if it starts with `/seo-admin`) or `/seo-admin`.
  - Wrong credentials: "The email address or password is incorrect."
  - Rate limited: "Too many attempts. Wait a few minutes and try again."
- **`getSeoAuth()`** (server, wrapped in React `cache`) reads the verified JWT claims (`auth.getClaims()`) and takes the email.
  - **No `seo_users` row yet:** look up the host role. Host `admin` creates the user with role `super_admin`; host `manager` gets `editor`. Any other role, or a client-portal login, gets no SEO access.
  - **Row exists but has no role:** a host admin gets `super_admin`.
  - **`status = 'disabled'`:** refused even with a valid host session.
  - **`last_login_at`:** updated at most every 10 minutes.
- **Results:** `{ user }` or `{ user: null, reason: 'signed_out' | 'no_access' | 'disabled' }`.
- **Logout:** `POST /api/v1/auth/logout` signs out of Supabase, audits `auth.logout` and redirects (303) to the login page.
- **Standalone mode** (only for a site with no admin login of its own): add `seo_sessions`, scrypt password hashes (`salt:hash`, `timingSafeEqual`), and a lock for 15 minutes after 5 failures. Also add a 12-hour session cookie with a CSRF token, and a bootstrap Super Admin from `SEO_BOOTSTRAP_ADMIN_EMAIL/PASSWORD` (12+ characters). Everything else in this document is unchanged.

### 3.2 Layout gate and proxy
- **`proxy.ts` on `/seo-admin/*`:**
  - Refresh the Supabase session.
  - Pass the path in an `x-pathname` request header.
  - Redirect signed-out visitors to `/seo-admin/login?next=…`.
  - Set `X-Robots-Tag: noindex, nofollow` and `Cache-Control: private, no-store` on every response.
- **`app/seo-admin/layout.tsx`** (`dynamic = "force-dynamic"`):
  - The login path renders without chrome.
  - Signed-out visitors are redirected to the login page.
  - `no_access` and `disabled` show a WordPress-style error box with a "Log out and switch account" button.
  - Otherwise it renders `SeoAdminChrome` and schedules `tickScheduler()` with `after()`.
  - Metadata: `title: { template: '%s | SEO Admin' }`, `robots: noindex, nofollow`.
- **Public chrome:** the public site chrome must skip `/seo-admin` (no public header, footer, chatbot, WhatsApp button, cookie banner or popups).

### 3.3 API guard
The guard is `authenticateApiRequest(req, permission?)`. The `handler()` wrapper calls it:
1. No user: 401 `{ error: 'unauthenticated', message: 'Session expired. Please log in again.' }`. For no access or disabled: 403 with "Your account does not have access to SEO Admin." or "Your SEO Admin account is disabled.".
2. POST, PUT, PATCH and DELETE are accepted only from the same origin. Either the `Origin` host equals the request host (`x-forwarded-host` or `host`), or there is no `Origin` and `Sec-Fetch-Site` is `same-origin`. Anything else gets 403 `invalid_csrf_token`, "Cross-site request rejected. Reload the page and try again." (Standalone mode also accepts the `x-csrf-token` header.)
3. Missing permission: 403 `{ error: 'forbidden', message: "Permission 'x.y' is required for this action." }`.

The browser client (`components/seo-admin/api-client.ts`) handles every response the same way:
- It returns `{ ok, status, data, message }`.
- On 401 it sends the user to the login page with `next` set.
- On a network failure it says "Network error. Check your connection and try again.".

### 3.4 Roles and permission matrix
Roles: `super_admin`, `admin`, `seo_manager`, `editor`, `author`. A user's permissions are the union of their roles; the Users screen gives each user one role.

| Permission | super_admin | admin | seo_manager | editor | author |
|---|---|---|---|---|---|
| post.create | ✓ | ✓ | ✓ | ✓ | ✓ |
| post.edit (own drafts/pending) | ✓ | ✓ | ✓ | ✓ | ✓ |
| post.edit_any | ✓ | ✓ | ✓ | ✓ | |
| post.publish | ✓ | ✓ | ✓ | ✓ | |
| post.delete (trash/restore) | ✓ | ✓ | | ✓ | |
| post.delete_permanent | ✓ | ✓ | | | |
| seo.edit | ✓ | ✓ | ✓ | ✓ | ✓ |
| seo.edit_advanced (robots meta, canonical) | ✓ | ✓ | ✓ | | |
| seo.reports | ✓ | ✓ | ✓ | ✓ | |
| robots.edit | ✓ | | ✓ | | |
| redirects.edit | ✓ | ✓ | ✓ | | |
| sitemaps.manage | ✓ | ✓ | ✓ | | |
| indexing.submit | ✓ | ✓ | ✓ | ✓ | |
| gsc.connect | ✓ | | | | |
| schema.edit | ✓ | ✓ | ✓ | ✓ | |
| schema.edit_custom | ✓ | ✓ | ✓ | | |
| taxonomy.manage | ✓ | ✓ | ✓ | ✓ | |
| authors.manage | ✓ | ✓ | ✓ | | |
| media.upload | ✓ | ✓ | ✓ | ✓ | ✓ |
| media.edit | ✓ | ✓ | ✓ | ✓ | |
| media.delete | ✓ | ✓ | | ✓ | |
| settings.seo_global | ✓ | ✓ | ✓ | | |
| settings.permalinks | ✓ | | | | |
| users.manage | ✓ | ✓ | | | |
| audit.read | ✓ | ✓ | ✓ | | |

- `post.read` is granted to every signed-in role.
- Keep the matrix in one browser-safe module (`permissions.ts`) and seed the same matrix in SQL.
- **Object rule `canEditPost`:**
  - `post.edit_any` can edit any post;
  - otherwise the user needs `post.edit` **and** must be the post's creator **and** the status must be `draft` or `pending_review`.
- **Admin roles** (`super_admin`, `admin`, `seo_manager`) are the only ones who can:
  - edit Custom HTML blocks (the classic editor's own HTML body is not a custom block);
  - edit custom JSON-LD;
  - take over an edit lock.
- **Tag creation:** new tags can be created inline by anyone with `post.create`. Categories need `taxonomy.manage`.

Role help text shown on the Users screen:
- super_admin: "Everything, including integrations and permalinks"
- admin: "Posts, SEO, redirects, media and users (not robots.txt or integrations)"
- seo_manager: "All SEO, schema, redirects and robots.txt"
- editor: "Write, publish and manage content"
- author: "Write own drafts and submit for review"

---

## 4. Database (PostgreSQL / Supabase)

One idempotent migration (`create … if not exists`, `on conflict do nothing`) creates all of the following:
- All tables are prefixed `seo_`.
- Primary keys are `uuid` (`gen_random_uuid()`) unless noted.
- Timestamps are `timestamptz`.
- **Security:** RLS is enabled on every `seo_*` table with **no policies**, and `anon`/`authenticated` get no grants (`revoke all`). Only the server's service role reads and writes.

**Users and roles**
- `seo_roles(id varchar pk, name, description)`, `seo_permissions(id pk, category, description)`, `seo_role_permissions(role_id, permission_id)`, seeded with the matrix above.
- `seo_users(id, email unique, name, password_hash default '!sso-only', status 'active'|'disabled', mfa_enabled, mfa_secret_enc, failed_logins, locked_until, last_login_at, created_at, updated_at)` with generated column `display_name = name`.
- `seo_user_roles(user_id, role_id)`.
- *(standalone mode only)* `seo_sessions`.

**Media**
- `seo_media(id, filename, storage_path, url, mime_type, width, height, size_bytes, checksum_sha256, title, alt default '', caption, description, credit, license, focus_x, focus_y default 50, is_decorative_default, iptc jsonb, uploaded_by, wp_id unique, created_at, updated_at)` with generated aliases `alt_text`, `file_size`.
- `seo_media_variants(id, media_id, purpose, format, width, height, size_bytes, storage_path)`.
- `seo_media_usage(media_id, entity_type, entity_id, field)`: deleting media that is in use is refused.
- Storage: a **public** bucket `seo-media`, created by the migration. Files go under `YYYY/MM/`.

**Taxonomies and authors**
- `seo_categories(id, parent_id, name, slug unique, description, seo_title, meta_description, robots_index default true, canonical_url, og_image_media_id, wp_id unique)`.
- `seo_tags(id, name, slug unique, description, seo_title, meta_description, robots_index nullable, wp_id unique)`.
- `seo_authors(id, user_id, display_name, slug unique, job_title, bio_short, bio_long, photo_media_id, avatar_url, credentials jsonb [], same_as jsonb [], expertise jsonb [], is_reviewer, x_handle, email, active, wp_id unique)`.

**Posts (one main row plus 1:1 extension tables)**
- `seo_posts(id, status check in (draft, pending_review, scheduled, published, unpublished, trashed), prior_status, title, slug, body_json jsonb {"blocks":[]}, body_html, excerpt, featured_media_id, featured_alt_override, featured_caption_override, primary_category_id, published_at, modified_at, scheduled_at, unpublish_behavior '404'|'410'|'301', trashed_at, trashed_by, version int default 1, word_count, reading_time_min, template, show_updated_date, language, created_by, created_at, updated_at, wp_id unique, legacy_path)`.
  - Slugs are unique among non-trashed posts (partial unique index).
  - `legacy_path` is unique when not null.
  - Name the featured-media foreign key `seo_posts_featured_media_id_fkey`; selects embed it as `featured:seo_media!seo_posts_featured_media_id_fkey(*)`.
- `seo_post_seo(post_id pk, focus_keyword, additional_keywords jsonb [], seo_title_raw, seo_title_effective, seo_title_hash, meta_description_raw, meta_description_effective, meta_description_hash, canonical_url, robots_index default true, robots_follow default true, robots_advanced jsonb {nosnippet:false,max_snippet:-1,max_image_preview:"large",max_video_preview:-1,noimageindex:false,notranslate:false,noarchive:false}, breadcrumb_title, custom_h1, sitemap_include default true, is_cornerstone default false)`.
  - `additional_keywords` holds at most 4 values, so there are 5 focus keywords in total.
- `seo_post_social(post_id pk, use_seo_values default true, og_title, og_description, og_image_media_id, twitter_card default 'summary_large_image', twitter_title, twitter_description, twitter_image_media_id)`.
- `seo_post_schema(post_id pk, article_type default 'BlogPosting', headline_override, description_override, faq_enabled default true, howto_enabled default true, custom_jsonld jsonb, custom_mode 'add'|'replace', disable_auto, validation_status, validation_report jsonb, validated_at)`.
- `seo_post_geo_aeo(post_id pk, primary_question, related_questions jsonb, answer_summary, intent default 'informational', primary_entity jsonb {name, sameAs}, secondary_entities jsonb, original_insight, insight_note, review_interval_months default 12, reviewed_at, reviewed_by → authors)`.
- `seo_post_authors(post_id, author_id, position, role 'author'|'reviewer')`, `seo_post_categories(post_id, category_id)`, `seo_post_tags(post_id, tag_id)`.
- `seo_post_references(id, post_id, position, title, url, publisher, published_date, accessed_date, note, last_status, last_checked_at)`.

**Editing support**
- `seo_post_revisions(id bigint identity, post_id, revision_no, action 'create'|'update'|'minor_update'|'publish', snapshot jsonb, scores jsonb, source, created_by, created_at, unique(post_id, revision_no))`.
  - New revisions store `{ format: 2, status, payload }`.
  - Imported revisions use `format: 1` and are partial (not restorable).
- `seo_post_autosaves(post_id, user_id, snapshot jsonb, saved_at, pk(post_id,user_id))`.
- `seo_edit_locks(post_id pk, user_id, acquired_at, heartbeat_at)`.

**Scoring**
- `seo_scoring_config(version pk, config jsonb, active)`: weights and thresholds (8.3).
- `seo_analysis(post_id pk, config_version, overall, basic, additional, readability, technical, geo, aeo smallint, checks jsonb, analyzed_at)`.
  - `config_version` stores the code constant `SCORE_VERSION` (8.4).

**Links, redirects, 404s**
- `seo_links(id bigint, source_post_id, target_url, target_url_normalized, target_post_id, is_internal, anchor_text, rel, position, last_status, redirect_target, last_checked_at)`.
- `seo_redirects(id, source_path unique, match_type 'exact'|'regex', priority, target_url, target_post_id, http_code in (301,302,307,308,410,451), active, auto_created, hits, last_hit_at, notes, created_by, created_at)`.
- `seo_url_tombstones(path pk, former_post_id, http_code default 410, original_title, deleted_by, created_at)`.
- `seo_not_found_daily(path, day, hits, referrers jsonb, ua_classes jsonb, status 'new'|'ignored'|'redirected', pk(path, day))`.

**Technical SEO and indexing**
- `seo_sitemap_files` (optional cache).
- `seo_robots_txt_versions(id, content, created_by, created_at, active, note)`: seed one active version (12.2).
- `seo_indexing_submissions(id bigint, post_id, url, channel in (gsc_sitemap, gsc_manual, indexing_api, indexnow, bing), action in (submit, update, delete, inspect), triggered_by in (user, event, retry), user_id, requested_at, response_code, response_excerpt, status in (queued, submitted, accepted, failed), attempts, next_retry_at, completed_at)`.
- `seo_index_inspections(id bigint, post_id, url, inspected_at, verdict, coverage_state, indexing_state, robots_txt_state, page_fetch_state, last_crawl_time, google_canonical, user_canonical, rich_results jsonb, inspection_link, raw jsonb)`.
- `seo_search_performance_daily(post_id, date, clicks, impressions, ctr, position)`, `seo_search_queries_28d(id, post_id, query, clicks, impressions, position, refreshed_at)`.
- `seo_live_verifications(post_id pk, due_at, checked_at, ok, problems jsonb)`: the queue and result of the live page check (11.3).

**Settings, credentials, audit, jobs**
- `seo_settings(key pk, value jsonb, updated_by, updated_at)` and `seo_settings_history(id, key, value, changed_by, changed_at)`.
  - Keys: `general`, `indexing`, `llms`, `gsc`, `gsc_sitemap_submit`.
- `seo_integration_credentials(id pk, provider, encrypted_payload, scopes, status, created_by, created_at, rotated_at, last_used_at)`.
  - Encrypted with AES-256-GCM. The key is sha256(env `SEO_ENCRYPTION_KEY`, 16+ characters). The payload is `iv.tag.data` in base64.
- `seo_audit_logs(id bigint, actor_id, actor_role, action, entity_type, entity_id, before jsonb, after jsonb, ip_hash, user_agent, created_at)`.
  - Insert-only: a trigger raises on UPDATE and DELETE.
- `seo_scheduled_jobs(id bigint, event_type, aggregate_id, payload jsonb, status in (pending, processing, done, failed), attempts, available_at, last_error, created_at)`: the transactional outbox.

**WordPress migration archive** (only on sites migrating from WordPress)
- `wp_id` columns as above.
- `seo_wp_post_source(wp_id pk, post_id, raw_post jsonb, rankmath_head text, imported_at)`: a verbatim archive that survives deleting WordPress.
- `seo_wp_migration_log(id bigint, run_id, level, message, created_at)`.

**View** `seo_post_list` (`security_invoker = true`, revoked from `anon`/`authenticated`) has one row per post with the list and filter fields:
- post fields: `id, status, title, slug, legacy_path, excerpt, created_at, created_by, published_at, modified_at, scheduled_at, featured_media_id, primary_category_id`;
- `month` = `to_char(coalesce(published_at, created_at),'YYYY-MM')`;
- SEO fields with defaults: `focus_keyword, meta_description_raw, robots_index, sitemap_include, is_cornerstone, article_type`;
- `seo_score` (overall) and `score_version`;
- link counts `links_internal`, `links_external` and `links_incoming`. Incoming counts only distinct published source posts, excluding self-links.

**Functions** (execute revoked from public):
- `seo_claim_job()`: `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED) RETURNING *`.
- `seo_redirect_hit(id)`: increments hits and sets `last_hit_at`.
- `seo_log_404(path, referrer, ua_class)`: upserts the daily row, counting hits, up to 10 referrers and UA classes.

**Indexes:**
- posts: `(status, published_at desc)` and `(status, modified_at desc)`;
- post_seo: `lower(focus_keyword)` and the title and description hashes;
- analysis: `overall`, `geo`, `aeo`;
- links: source, target, normalized URL;
- redirects: active source path;
- audit: `(entity_type, entity_id)` and `created_at desc`;
- jobs: `(status, available_at)`;
- indexing: `(post_id, requested_at desc)`;
- inspections: `(post_id, inspected_at desc)`.

---

## 5. Design system (WordPress admin look)

Scope every rule under `.sa-root`. Font stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen-Sans, Ubuntu, Cantarell, "Helvetica Neue", sans-serif`. Base `13px/1.4em`. `box-sizing: border-box` for all. **Class names:** prefix component classes with `sa-`, `rm-`, `mf-`, `sn-`, or use WordPress names that are not Tailwind utilities. For example, the fixed-layout table class is `sa-fixed`, never `fixed` (section 22).

### 5.1 Tokens
| Token | Value | Use |
|---|---|---|
| `--sa-bg` | `#f0f0f1` | Canvas |
| `--sa-text` | `#3c434a` | Body text |
| `--sa-heading` | `#1d2327` | Headings, strong text |
| `--sa-muted` | `#646970` / `#50575e` | Help text, counts |
| `--sa-border` | `#c3c4c7` | Boxes, tables |
| `--sa-border-soft` | `#dcdcde` | Inner dividers |
| `--sa-input-border` | `#8c8f94` | Inputs |
| `--sa-accent` | `#3858e9` | Links, primary buttons, current menu item, media selection |
| `--sa-accent-dark` | `#2145e6` | Hover/pressed |
| `--sa-accent-light` | `#72aee6` | Menu hover text |
| `--sa-menu` | `#1d2327` | Admin bar + left menu |
| `--sa-menu-sub` | `#2c3338` | Open sub-menu |
| `--sa-stripe` | `#f6f7f7` | Odd table rows, secondary button bg, media sidebar |
| `--sa-red` | `#d63638` (text `#b32d2e`) | Errors, delete links |
| `--sa-green` | `#00a32a` | Success notice border |
| `--sa-amber` | `#dba617` (text `#996800`) | Warnings |
| Rank Math accent | `#0f9fe0` | Active tab underline, "Edit Snippet" button |
| Score good / ok / poor (list badge) | `#4ab866` / `#f0b849` / `#e65054` | White text |
| Score text/bg in editor | good `#2e9b4e` on `#e8f5ea`; ok `#b7791f` on `#fcf3d8`; poor `#c53030` on `#fcebea` |
| Checklist icons | pass `#7ad28a` (✓), fail `#f0908d` (✕), needs improvement: ring `#f6ad55` with ✓ |

Radii: 3px buttons, 4px inputs/boxes; no large rounded cards. Shadows: `0 1px 1px rgba(0,0,0,.04)` on boxes only.

### 5.2 Components
- **Page title**: `h1.wp-heading-inline` 23px, weight 400, padding `9px 0 4px`, inline, followed by a **page-title-action** button ("Add Post", "Add New Post") and `<hr class="wp-header-end">`. Optional subtitle paragraph in muted 13px.
- **Buttons**: `.button` = 30px min-height, `0 10px` padding, 13px, 1px accent border, `#f6f7f7` bg, accent text. `.button-primary` = accent bg, white text; hover darker. Disabled = `#a7aaad` text, `#dcdcde` border. Danger confirm buttons use `#b32d2e` bg. `.button-link` = text link look.
- **Inputs/selects/textarea**: 30px min-height (40px and 16px font on ≤782px), 1px `#8c8f94` border, 4px radius, 14px font; focus border accent + `0 0 0 1px accent` ring. Selects: custom chevron, `appearance:none`. Checkboxes/radios native with `accent-color`.
- **View filter links** (`ul.subsubsub`): inline `All (123) | Mine (122) | Published (114) | …`, separators `|` in `#a7aaad`, current item black bold, counts muted. Hide zero-count optional views (Pending, Scheduled, Unpublished, Trash).
- **List table** (`table.widefat.sa-fixed.striped`, `table-layout: fixed`, width 100% of the content area): white, 1px border, header cells 14px weight 400 with bottom border, cells `8px 10px`, odd rows `#f6f7f7`, hover `#f0f6fc`, sortable headers show stacked ▲▼ (active arrow dark), a `tfoot` repeating the headers, checkbox column (2.2em) with select-all in head and foot. Wrap it in `.sa-table-scroll` (horizontal scroll only at ≤782px, table min-width 720px there).
- **Row actions**: under the primary column title, hidden until row hover or focus-within: `Edit | Quick Edit | Trash | View`, 13px, delete/trash in red.
- **Pagination** (top-right and bottom-right of tables): "123 items", buttons `«  ‹  [page input] of N  ›  »`; disabled ones greyed.
- **Postbox / metabox**: white, 1px border; header row (min-height 46px, 14px semibold title) with **move up ▲**, **move down ▼** and **collapse** buttons; clicking the title also toggles. Body padding `6px 12px 12px` or flush.
- **Notices**: white box, 1px border, 4px left border: success green, error red, warning amber, info accent. 10–12px padding, 13px text; optional × dismiss. A status message starting with "Error" renders as an error notice, any other as success.
- **Modals**: dark overlay `rgba(0,0,0,.5)` (z-index 150), white panel max 540px (wide 860px), title, content, right-aligned "Cancel" + primary/danger confirm. Click overlay or Escape closes. `ConfirmModal` can require typing a word.
- **Side panel** (Snippet Editor): fixed right panel `min(840px,100%)`, full height, overlay `rgba(0,0,0,.45)`, Escape closes.
- **Media frame**: section 7.16.
- **Badges**: score badge `N / 100` (padding 8px 12px, white text on score colour, "—" grey when not analysed); count pills.
- **Tabs (in-page)**: either `subsubsub` links or underline tabs (`3px` accent bottom border on active).

### 5.3 Responsive & accessibility
- ≤1100px: dashboard widgets one column. ≤960px: editor sidebar and term-screen columns stack.
- ≤782px: admin bar 46px; left menu becomes an off-canvas drawer (190px) opened by a hamburger in the admin bar, with a dark scrim to close; content padding 12px; inline multi-column grids collapse to one column; tables scroll horizontally.
- ≤900px: the media frame fills the screen and its details sidebar moves under the grid.
- Visible focus ring on every interactive element; every icon-only button has `aria-label`; dialogs use `role="dialog" aria-modal="true"`; menus use `aria-current="page"`; respect `prefers-reduced-motion`.
- Neutralise the public site's global element styles inside `.sa-root` (links, headings, lists, `nav`, pseudo-element underlines).

---

## 6. App shell and navigation (`SeoAdminChrome`, client component)

Props: `name` (display name), `roles` (role names, comma list), `siteName` (from Settings), `children`.

**Admin bar** (fixed top, 32px, `#1d2327`, 13px, items 0 10px, hover bg `#2c3338` text `#72aee6`):
`[☰ mobile only] [round logo badge with site initials] {siteName} SEO · View site (/blog, new tab) · ＋ New → /seo-admin/blog/new … (right) Howdy, {name} (title = roles) · Log Out (POST form to /api/v1/auth/logout)`.

**Left menu** (160px, sticky below the bar, full height, scrollable), items 14px with a 20px icon:

| Top level | Href | Sub-items |
|---|---|---|
| Dashboard | /seo-admin | — |
| Posts | /seo-admin/blog | All Posts, Add New (/blog/new), Categories, Tags, Authors |
| Media | /seo-admin/media | — |
| SEO | /seo-admin/seo/reports | Reports, Redirects, Robots.txt, Sitemaps & Indexing, Integrations, Settings |
| Users | /seo-admin/seo/users | Users & Roles |
| Tools | /seo-admin/seo/audit-log | Audit Log, XML Sitemap ↗ (/sitemap_index.xml, new tab) |

(While a WordPress migration is in progress, Tools also has "Import from WordPress" → `/seo-admin/tools/import`. Remove it with the importer, section 21.)

Active logic: flatten all internal links; the **longest href that equals the path or is a prefix followed by `/`** wins (`/seo-admin` matches only exactly). The current top-level item is accent-filled with white text and shows its sub-menu (bg `#2c3338`, 13px items, current sub-item white and semibold, others 70% white). Close the mobile drawer on route change.

Main area: `<main class="sa-main"><div class="sa-wrap">` with padding `0 20px 40px`, max-width ~1500px. `.sa-main` needs `min-width: 0` so wide children never push past the viewport.

---

## 7. Screens

All client screens show loading text ("Loading…"), an empty-state sentence, and permission errors as a red notice ("You do not have permission to view this screen. It needs the "x.y" permission."). Server pages use a `Gate` component (`<Gate permission title>{(user) => …}</Gate>`). Status messages after actions use `StatusNotice`.

### 7.1 Login: `/seo-admin/login`
WordPress login look on the grey canvas, centered column 320px, top padding 8%:
- Logo: 84px dark circle with site initials in `#72aee6`, then site name, 20px semibold.
- White box (1px border, padding 26px 24px): error notice (red left border) if any; "Email Address" input; "Password" input (both 40px high, 24px text); right-aligned primary "Log In" button ("Logging in…" while busy).
- Below: muted note "Use your admin email and password."

### 7.2 Dashboard: `/seo-admin`
Title "Dashboard" and page-title-action "Add New Post". Before computing, refresh stale or missing scores (`backfillAllMissing(40)`).

Two-column widget grid (postboxes with title bar):
1. **At a Glance**: links "**N** Published / Drafts / Pending review / Scheduled / Unpublished / Trash", each → `/seo-admin/blog?status=…`.
2. **Average Scores (Published Posts)**: 2×2 tiles: SEO score, Readability, GEO score, AEO score, each `N/100`.
3. **SEO Quality Distribution**: three bars with a 4px coloured left border:
   - High quality (80–100), green;
   - Needs improvement (60–79), amber;
   - Poor / high risk (0–59), red.

   Each bar shows a post count and links to `/seo-admin/blog?score_band=good|ok|poor`.
4. **Indexing Submissions (IndexNow / GSC)**: four metrics Queued / Submitted / Accepted / Failed (last 90 days), note "Statuses follow verified evidence only: Submitted → Accepted → Crawled → Indexed."
5. **SEO & Crawlability Issues** (full width): rows with a count pill linking to a filtered Posts list. A pill is red when the count is above 0 and the row is a problem, amber when it is advisory, grey at 0. Rows:
   - Missing meta description (`missing=meta_description`)
   - Missing focus keyword (`missing=focus_keyword`)
   - Missing featured image (`missing=featured_image`)
   - Non-indexable posts (noindex) (`robots_index=false`, advisory)
   - Orphan posts (0 inbound links) (`orphans=true`)
   - Low SEO score (<60) (`score_band=poor`)
6. **Recent 404 URLs** (last 30 days, top 10): `path` (monospace) + "N hits", empty state "No recent 404s captured.", link "Create a redirect →".

### 7.3 Posts list: `/seo-admin/blog` (server component)
Exactly the WordPress "Posts" screen with the Rank Math "SEO Details" column.
- Title "Posts" + "Add Post".
- **Views** (left): All, Mine, Published, Drafts, Pending*, Scheduled*, Unpublished*, Pillar Content, Trash* (* hidden when 0). Query params: `status`, `mine=1`, `pillar=1`.
- **Search** (right): input + "Search Posts" (`q`, matches title, slug, focus keyword); keeps current view.
- **Toolbar row:**
  - Bulk actions select + Apply (7.3.1).
  - "All dates": the months that have posts, `m=YYYY-MM`, labelled like "November 2026".
  - "All Categories": `category_id`.
  - "Rank Math" SEO filter select (`seo`), with these options:
    - `Rank Math` (no filter)
    - `SEO Score: Good (80–100)` (`score:80-100`)
    - `SEO Score: Good / Needs Improvement (60–79)` (`score:60-79`)
    - `SEO Score: Poor (below 60)` (`score:0-59`)
    - `SEO Score: No Data` (`score:not_analyzed`)
    - `Noindex posts`, `Missing focus keyword`, `Missing meta description`, `Missing featured image`, `Orphan posts`
  - "Filter" button. The pager sits on the right.
  - The long-form params from the dashboard (`score_band`, `missing`, `robots_index`, `orphans`, `author_id`, `tag_id`) must also work.
- **Table** (`widefat sa-fixed striped`) columns: checkbox | **Title** | Author (16%) | Categories (16%) | **SEO Details** (26%, accent header).
  - Title sorts asc/desc via `orderby=title&order=`; the default sort is `created_at` desc.
  - **Title cell:**
    - Bold accent link to the editor.
    - Status suffix " — Draft", " — Pending", " — Scheduled" or " — {status}" (none for published or trashed).
    - Row actions `Edit | Trash | View`. View opens the public URL for published posts; for any other status it is `Preview` → `/preview/{id}`.
    - In the Trash view the row actions are `Restore | Delete Permanently`.
    - Trash confirms "Move "{title}" to the Trash? Its address will return 410 Gone." and POSTs `/trash` with `{behavior:'410'}`.
    - Delete Permanently asks the user to type DELETE, then sends `DELETE /api/v1/posts/{id}` with `{confirm:'DELETE'}`.
  - **SEO Details cell:**
    - score badge `N / 100` (green ≥80, amber ≥60, red <60, "—" when no data);
    - "**Keyword:** {primary focus keyword}", or muted "Not set";
    - "**Schema:** Article ({article_type or BlogPosting})";
    - "**Links:** 🔗 internal | ↗ external | ↩ incoming".
  - Empty table: "No posts found."
- Bottom: bulk toolbar + pager, then link "Export CSV" (`/api/v1/posts/export?{current filters}`).
- 20 posts per page. Before rendering, run `backfillMissing(ids)`; if anything was refreshed, query again so the list shows the same score as the editor.

#### 7.3.1 Bulk actions (`BulkToolbar`, client)
Actions: Move to Trash (danger), Restore (Trash view only), Set to index, Set to noindex, Include in sitemap, Exclude from sitemap, Delete Permanently (danger). Required permission per action: trash/restore `post.delete`; delete_permanent `post.delete_permanent`; index/sitemap toggles `seo.edit_advanced`. Only permitted actions are listed.

Two-step flow via `POST /api/v1/posts/bulk`:
1. **Dry run.** Send `{action, ids}` with no token. The server answers `{dryRun:true, count, affected:[{id,title,status}], token}`, where token = HMAC-SHA256(secret, `userId|action|sortedIds`).
2. **Confirm modal.** Title "{Action}: N post(s)", listing up to 15 titles and then "…and N more". For a permanent delete it shows red "This cannot be undone. Type DELETE to confirm.", and the confirm button stays disabled until the user has typed `DELETE`.
3. **Apply.** Send the same body plus `token` (and `confirm`). The server signs again and compares with `timingSafeEqual`; on a mismatch it answers 409 "Selection changed. Review and confirm again." A permanent delete covers at most 100 posts per action. "Include in sitemap" fails for noindex posts.
4. **Result.** Show "N post(s) updated, M failed: …", clear the checkboxes and refresh. If nothing succeeded, show it as an error.

Checkbox wiring: row checkboxes `name="sel"`; select-all checkboxes (head and foot) carry `data-select-all` and toggle all rows and each other. "Select at least one post first." if none.

### 7.4 Post editor: `/seo-admin/blog/new` and `/seo-admin/blog/{id}`
The server page (`editor-data.ts`) loads:
- the post, with seo, social, schema, geo_aeo, categories, tags, authors, reviewer, references and featured media;
- every category (with counts and parents), every tag (with counts) and the active authors;
- Settings (site name, title template, separator, description template);
- the current user (id, roles, permissions);
- the count of this post's links whose `last_status >= 400`;
- the revision count.

Trashed or missing posts show "This post does not exist or is in the Trash. Open the Trash". Users who fail `canEditPost` see a permission notice. The page renders the client `PostEditor` with `key={post.id}`.

**Layout**: title "Add Post" / "Edit Post" (+ "Add Post" button when editing). Notices stack. Two columns: main `minmax(0,1fr)` and sidebar `280px`, gap 20px (one column on smaller screens).

**Main column, top to bottom**
1. **Title input**: placeholder "Add title", font 1.7em, 1px `#8c8f94`, inset shadow.
2. **Permalink row** (when title/slug exists): "**Permalink:** {SITE_URL}/blog/**{slug}** [Edit]" → inline slug input (lowercase, `[a-z0-9-]` only) + OK. Imported posts with `legacy_path` show that URL read-only. New posts auto-generate the slug from the title (lowercase, strip non-word, spaces → hyphens, max 100) until the user edits it. **No trailing slash.**
3. **Content editor**, in one of two modes:
   - **Classic**, the default when the body is empty or a single `raw_html` block (see 7.4.1);
   - **Blocks** (see 7.4.2).

   The status bar under the editor shows "Word count: N", the autosave time and "Unsaved changes", plus a "Switch to block editor / Switch to classic editor" link. Switching asks for confirmation:
   - classic → blocks converts the HTML with the paste-cleaner;
   - blocks → classic renders the blocks to HTML and keeps a TOC placeholder.
4. **Excerpt** postbox (collapsed when empty). Help: "Excerpts are optional hand-crafted summaries shown on the blog index. They are never used as the meta description."
5. **Rank Math SEO** metabox (7.4.3).
6. **Search Engine Indexing** postbox (published posts only): `IndexingPanel` (7.11) + live page check.
7. **Revisions** metabox (existing posts only) (7.4.6).

**Sidebar metaboxes (default order)**: Publish, Format, Categories, Tags, Author, Link Suggestions, Featured image. Each box can be moved up/down and collapsed; the order is saved to `localStorage` key `mf-editor-box-order` (validate that it contains all ids).

#### 7.4.1 Classic editor
Header row: "🖼 Add Media" button (left) and **Visual | Code** tabs (right, WordPress tab style).

**Visual toolbar** (`#f6f7f7`), left to right:
- Format dropdown: Paragraph, Heading 1–6 and Preformatted, with shortcuts "Shift+Alt+1…7" (7 = Paragraph).
- Bold, Italic, Underline, Strikethrough
- Bulleted list, Numbered list, Blockquote
- Align left / center / right
- Insert/edit link (Ctrl+K), Remove link, Horizontal line, Clear formatting, Undo, Redo
- Right-aligned: distraction-free fullscreen toggle

Bold, italic, underline, strikethrough and the format dropdown reflect the current selection (`queryCommandState`).
- Surface: `contentEditable`, min-height 420px, Georgia 17px/1.9, padding 16px 24px; styles for headings, blockquote (accent left border), tables, images max-width 100%. Keep the DOM in sync with outside changes without moving the caret.
- Link bar: URL input ("Paste URL or type to search"), "Open in new tab" checkbox (adds `target=_blank rel=noopener`), Add Link / Cancel; reject `javascript:`, `data:`, `vbscript:`.
- **Add Media** opens the media frame (7.16) titled "Add media" with the button "Insert into post". It inserts `<figure><img src alt width height loading="lazy"></figure>`. **No warning when the alt text is empty.**
- Paste: HTML paste strips script/style/meta/link/iframe/object/embed/form/title/noscript and every style/class/id/on* attribute, removes tracking params, H1 → H2.
- Code mode: monospace textarea of the raw HTML. The body is stored as one `raw_html` block with `data.classic = true` and sanitized on the server.

#### 7.4.2 Block editor
Block types (label → default data):
- Paragraph `{text}`, Heading `{level:2,text,anchorId?}`, List `{style:'unordered'|'ordered', start?, items:[]}`.
- Table `{withHeaderRow:true, caption, content:[[..]]}`.
- Image `{url, alt, caption, isDecorative, width, height, mediaId}`, Gallery `{images:[{url,alt}]}`.
- Quote `{text, caption}`, Callout / note `{tone:'info'|'warning'|'success', title, text}`, Key takeaways `{title:'Key Takeaways', items}`.
- FAQ `{heading:'Frequently Asked Questions', items:[{question, answer}×2]}`, Steps (how-to) `{title:'Steps', steps:[{name,text}]}`, Table of contents `{}`.
- Code `{code, language}`, Video link `{url, title}` (YouTube/Vimeo only), Divider `{}`, Button / call to action `{text, url}`.
- Custom HTML (admin only) `{html}`.

- **Block cards:** each block is a card with a header (type label, ↑ ↓, duplicate ⧉, delete 🗑) and an "+ Add block" select between blocks. Undo/Redo keeps 50 steps, merging edits within 600ms into one step. The header shows "~N words · M min read (225 wpm) · K headings".
- **Rich text fields:**
  - Buttons: B, I, U, S, inline code, sup, sub, 🔗 Link, Clear; shortcuts Ctrl+B/I/K.
  - Link bar: a URL, or a search of published posts by title; "Open in new tab"; rel checkboxes nofollow/sponsored/ugc.
  - Warn on generic anchors ("click here", "read more", "here", "this link", "link", "more").
- **Markdown shortcuts** in a paragraph: `## ` → H2, `### ` → H3, `#### ` → H4, `- `/`* ` → bullet list, `1. ` → numbered list. `# ` → H2 with the notice "A heading level 1 was converted to H2 (the post title is the only H1)."
- **Heading rules:** only H2–H4; the first heading must be H2; no skipped levels.
  - Live warnings: empty heading (blocks publishing), skipped level, heading >90 characters, repeated identical heading, keyword in >75% of H2/H3 (possible stuffing).
  - "Suggest question form" turns a heading into "What Is …?".
  - A collapsible "Heading outline" shows the tree with ⚠ markers.
- **Image and gallery blocks:**
  - The picker is the media frame titled "Select or Upload Media" (or "Add to gallery") with the button "Select".
  - Alt inputs say "Alt text (optional)" and are never marked red. "Decorative (no alt text needed)" empties the alt.
- **FAQ:** a question should be 5–150 characters; duplicates get a warning.
- **Table:** warn if it has fewer than 2 rows or columns.
- **Custom HTML:** only admin roles can edit it. Other roles see "This block contains custom HTML (N characters) and can only be edited by an Admin or SEO Manager. It is preserved as-is." Unknown block types are preserved.
- **Pasting rich HTML** (Word, Docs, web pages) into a paragraph converts it into blocks with the paste-cleaner. The cleaner keeps headings, lists, tables, links, bold and italic. It drops styles, fonts, classes, comments, empty paragraphs and the tracking params `utm_*`, `gclid`, `fbclid`, `mc_*`, `msclkid`. A pasted H1 becomes H2. A notice reports what was removed.

#### 7.4.3 Rank Math SEO metabox
Tab bar (`#f6f7f7`, icons): **General**, **Advanced**, **Schema**, **Social**; active tab has a 3px `#0f9fe0` underline.

**General tab**
- **"Preview":** a Google-style result.
  - URL line: the keyword-slug part in bold, truncated to 74 characters, followed by "⋮".
  - Title: `#1a0dab`, 22px, truncated to 60 characters, focus keyword in bold.
  - Description: `#4d5156`, truncated to 160 characters. When empty, the placeholder reads "Please provide a meta description by editing the snippet below. If you don't, Google will use the most relevant part of your post's content."
- "Edit Snippet" button (`#0f9fe0`) opens the **Preview Snippet Editor** (7.4.4).
- **"Focus Keyword (?)" tag input, up to 5 keywords:**
  - **Chips:** the first chip is the primary keyword (green `#7ad28a`, ★); the others are secondary keywords (orange `#fde8cd` bg, `#b45309` text). Each chip has a small ✕.
  - **Adding:** Enter, comma or blur adds a keyword; duplicates are ignored (case-insensitive). Backspace in the empty input removes the last chip. Removing the primary promotes the next keyword.
  - **At the limit:** after 5 keywords the input is disabled and its placeholder reads "Maximum 5 keywords".
  - **Live score:** the right side of the input shows `N / 100`, coloured by band. Its tooltip shows the grade and the points per category.
  - **Re-use warning:** when the primary keyword is already another post's focus keyword, an amber line says so.
  - **No per-keyword density table.** The density shows only in the checklist (a3).
- Checkbox "This post is Pillar Content (?)" (`is_cornerstone`).
- Collapsible check groups: **Basic SEO** (open by default), **Additional**, **Title Readability**, **Content Readability**. Group header shows a pill "✕ N Errors" (red) or "✓ All Good" (green). Each check row: status icon, message, "?" tooltip with the tip. Checks and messages: section 8.1.
- Debounced (600ms) `GET /api/v1/keyword-usage?keyword=…&exclude={id}` gives the "used before" count for a8.

**Advanced tab**:
- Robots Meta checkboxes **Index**, **Follow** and **Include in XML sitemap**. Turning Index off also unticks and disables the sitemap box.
- **Canonical URL**, with help "The canonical URL informs search engines which version of this page is the preferred one. Leave it empty to use the post URL."
- **Breadcrumb Title**.
- **Custom H1**, with placeholder "Leave empty to use the post title".
- Users without `seo.edit_advanced` see the robots and canonical fields disabled, with a note.

**Schema tab**:
- **Structured-data check** for the last saved version (`GET /api/v1/posts/{id}/seo-head`):
  - "Check"/"Re-check" button;
  - "✓ No problems found in the saved version.", or a list of ✕ errors and ⚠ warnings;
  - collapsible "Preview SEO head" (`<pre>` of the rendered head).
- "Article Schema Type": BlogPosting (Recommended), Article, NewsArticle.
- Checkboxes "Include FAQPage Schema (from FAQ blocks)" and "Include HowTo Schema (from Steps blocks)".
- "Custom Schema JSON-LD (Advanced)": a monospace textarea, validated on save, admin roles only.
- **Answer engines (AEO):** primary question, answer summary (20–60 words), primary entity name + sameAs URL.
- **References** list: title, URL, publisher, published date; add and remove.

**Social tab**:
- Checkbox "Use SEO Title and Meta Description for Social" (on by default).
- When it is off, two override groups appear:
  - "Facebook / Open Graph Custom Overrides" (title, description);
  - "X / Twitter Custom Overrides" (title, description, card type).
- Below, a card preview: featured image (140px cover, or a "default social image" placeholder), the host in capitals, the title and the description.

#### 7.4.4 Preview Snippet Editor (side panel)
Header "Preview Snippet Editor" + ×; tab "General". "Preview" with Desktop / Mobile icon toggles and the same SERP preview. Three grey cards (`#eef0f2`):
- **Title:**
  - Counter "N / 60 (Wpx / 580px)" and a 5-segment meter.
  - Help: "This is what will appear in the first line when this post shows up in the search results."
  - When no manual title exists, the field shows the title template (for example `%title% %sep% %sitename%`). Typing the template back clears the manual value. On save, variables are expanded into a fixed string.
- **Permalink:**
  - Counter "N / 75" (full URL length) and a meter.
  - The slug is editable (read-only for legacy paths).
  - Help: "This is the unique URL of this page, displayed below the post title in the search results."
- **Description:**
  - Counter "N / 160 (Wpx / 920px)" and a meter.
  - Textarea with the excerpt as placeholder.
  - Help: "This is what will appear as the description when this post shows up in the search results."

The meter has 5 segments coloured `#e2401c #f58d1d #e8b100 #9fbf2f #5aa832`, with empty segments `#e5e5e5`. Filled segments = ceil(ratio × 5); over the limit, all segments are red. The limits are: title over 60 characters or 580px, description over 160 characters or 920px, permalink over 75. Pixel width comes from an Arial 20px per-character table, with descriptions scaled ×0.7. Escape closes the panel.

#### 7.4.5 Sidebar boxes
**Publish** (flush):
- **Top row:** "Save Draft" ("Save as Pending" for pending posts; hidden when published; "Saving…" while busy) and "Preview" / "Preview Changes". Preview opens `/preview/{id}` and saves first if needed.
- **Status:** "Status: **Draft|Pending Review|Scheduled|Published|Unpublished** [Edit]". Edit expands the workflow links: Submit for review, Schedule…, Unpublish… (published only), Duplicate.
- **Visibility:** "Visibility: **Public** [Edit]". Only Public is supported; Edit shows a radio and OK.
- **Revisions:** "Revisions: **N** Browse", an anchor to the Revisions box.
- **Date:** "Published on: **Nov 21, 2026 at 17:39**", or "Scheduled for: …", or "Publish **immediately**", with [Edit] opening Schedule.
- **Lock Modified Date:** a toggle switch, the same as a minor update (`modified_at` is not bumped).
- **Score strip:** "📈 SEO: N / 100", coloured by band, with the category breakdown as tooltip.
- **Footer** (`#f6f7f7`):
  - "Move to Trash" red link, which opens a modal: 410, or 301 with a target.
  - The primary button: **Publish** for drafts, **Update** for published or scheduled posts (Update just saves).
  - Users without `post.publish` see "Submit for Review" instead.
- **Clicking Publish:**
  - A new post is saved, then published with the warnings acknowledged, and the editor opens on the new URL.
  - An existing post is saved first if it has unsaved changes, then `POST /publish {acknowledge_warnings:false}` is sent.
  - On 409 or 422 the **Pre-Publish Verification Checks** modal opens. It lists "Blocking Errors (Must fix before publishing)" and "Warnings (Recommended to review)", with buttons "Go Back & Fix" and, only when there are no blocking errors, "Acknowledge & Publish Anyway".

**Format**: radio list Standard (selected), Gallery, Image, Link, Quote, Video, Audio, Status, Aside. Only Standard is enabled (tooltip "This site publishes standard posts only.").

**Categories**:
- Tabs "All Categories | Most Used" (Most Used = top 10 by post count).
- A scrolling hierarchical checklist (max-height 230px).
- A checked category shows a "Primary" radio for `primary_category_id`. Unchecking the primary moves it to the next checked category.
- "+ Add Category" inline (`POST /api/v1/categories`); the new category is checked automatically.

**Tags**:
- Input + "Add". Comma-separated; missing tags are created with `POST /api/v1/tags`.
- Help: "Separate tags with commas".
- Chosen tags with ⊗ remove.
- "Choose from the most used tags" (top 20).

**Author**: multi-select of active author profiles (default: the author linked to the current user, else the first), plus a "Reviewed by" select.

**Link Suggestions**:
- **Saved posts** show `LinksPanel`:
  - "Incoming internal links (N)", with "⚠ Orphan: no published post links here yet." at 0;
  - "Outgoing links (N)" with ↪ internal / ↗ external and their status (red ≥400, amber 3xx);
  - "Similar content (possible duplicates)" with the % similarity;
  - "Suggestions" with title, URL, reason and a candidate anchor.
- **New posts** show "We can't show any link suggestions for this post. Try selecting categories and tags for this post, and mark other posts as Pillar Content to make them show up here."

**Featured image**, exactly WordPress:
- **No image:** a "Set featured image" link.
- **Image set:**
  - the image itself is a button that opens the media frame;
  - "Click the image to edit or update";
  - a red "Remove featured image" link.
- **Nothing else:** no alt field and no size or alt warnings in this box.
- **Media frame** (7.16): titled "Featured image", button "Set featured image", with the current image pre-selected.
- Picking an image sets `featuredMediaId` and clears `featured_alt_override`, so the image's own alt from the media library is used.

#### 7.4.6 Revisions box
List: avatar square, "{author name or System}, {relative time} ({Month D, YYYY @ HH:MM:SS})" where the date is a link. Relative time: "N mins ago", "N hours ago", "N days ago" (<14), "N weeks ago". Clicking loads the revision (`GET /revisions/{no}`); partial revisions show "This older revision is partial and cannot be restored."; otherwise confirm "Load this revision into the editor? Nothing is saved until you click Update." and apply it to the form (notice "Revision loaded into the editor. Click Update to keep it.").

#### 7.4.7 Editor behaviours
- **Dirty tracking:** compare a JSON key of the payload (without `version`/`minor_update`) with the last saved key. Warn with `beforeunload` while there are unsaved changes.
- **Autosave:**
  - Every 30 s while dirty (existing posts only, never while locked), `POST /api/v1/posts/{id}/autosave` with the payload, then show "Autosaved at HH:MM:SS".
  - On open, if a stored autosave differs from the saved post, a warning notice reads "An unsaved autosaved version from {date} was found. [Restore] [Dismiss]".
- **Edit lock:**
  - On open and every 45 s, `POST /lock`. On `pagehide` or unmount, `DELETE /lock` with keepalive.
  - If another user holds the lock (heartbeat within the last 2 minutes), an error notice reads "{name} is editing this post right now, so saving is turned off for you." Admin roles also get "Take over".
  - The server refuses saves while another user holds the lock (423).
- **Optimistic concurrency:** PATCH sends `version`. A 409 shows "Someone else updated this post after you opened it. [Overwrite] [Reload]"; Overwrite saves again without the version.
- **Messages:** "Post saved successfully.", "Published successfully!", "Published with acknowledged warnings.", "Post scheduled.", "Post unpublished.", "Submitted for review."; errors start with "Error:".
- **Live analysis:** recomputes on every change from:
  - the rendered HTML (`renderBlocksToHtml`);
  - the effective title (manual title with variables expanded, else the template) and effective description (manual, else the description template);
  - the slug or legacy path, and **all focus keywords**;
  - the **featured image** (url + alt);
  - the broken-link count and the robots and canonical values.

  It uses the same functions as the server, so the editor, the list and the dashboard show the same number.
- **Payload** fields (camelCase): `title, slug, bodyJson, excerpt, featuredMediaId, featuredAltOverride, featuredCaptionOverride, primaryCategoryId, authorIds, tagIds, categoryIds, reviewedBy, focusKeyword, additionalKeywords[] (max 4), seoTitleRaw, metaDescriptionRaw, canonicalUrl, robotsIndex, robotsFollow, breadcrumbTitle, customH1, sitemapInclude, isCornerstone, useSeoValues, ogTitle, ogDescription, twitterCard, twitterTitle, twitterDescription, articleType, faqEnabled, howtoEnabled, customJsonLd, primaryQuestion, answerSummary, primaryEntity {name, sameAs}, references [{title,url,publisher,publishedDate,note}], minor_update, version`. The server coerces untrusted JSON field by field and fills gaps from the saved post.
- **Workflow dialogs** (opened from Status → Edit; each saves first if there are unsaved changes):
  - **Schedule:** "Publish at (your local time)" datetime-local, with the note "The same checks as a normal publish run at the scheduled time. The post is published by the scheduler, so it can go live a few minutes late."
  - **Unpublish:** radios "404 Not found (temporary removal)", "410 Gone (permanent removal)", "301 Redirect to another page" + target.
  - **Move to trash:** 410, or 301 + target.

### 7.5 Categories and Tags: `/seo-admin/blog/categories`, `/seo-admin/blog/tags` (`TaxonomyScreen kind`)
WordPress term screen: title "Categories"/"Tags", notice area, search box right ("Search Categories"), then two columns 33% / 67%:
- **Left, "Add Category/Tag" form:**
  - Name: "The name is how it appears on your site."
  - Slug: "The "slug" is the URL-friendly version of the name. It is usually all lowercase and contains only letters, numbers, and hyphens."
  - Parent Category (categories only): "Assign a parent term to create a hierarchy. The term Jazz, for example, would be the parent of Bebop and Big Band."
  - Description: "The description is not prominent by default; however, some themes may show it."
  - Primary button "Add Category".
- **Right, list table:**
  - Bulk actions (Delete) and "N items".
  - Columns: checkbox, Name, Description, Slug, Count. All sort client-side; Count is right-aligned and links to the filtered Posts list.
  - Child categories are prefixed "— ".
  - Row actions: Edit | Quick Edit | Delete | View (public archive `/blog/category/{slug}` or `/blog/tag/{slug}`).
- **Quick Edit** opens an inline row (`#f0f6fc`) with Name and Slug.
- **Edit** adds Parent and Description. For categories it also adds SEO Title, Meta Description and "Allow search engines to index this archive". Buttons: Update / Cancel.
- **Delete confirmation:**
  - categories: "Posts only in a deleted category move to the default category, and its archive URL redirects to /blog/. Continue?";
  - tags: "Continue?".
- **Footer notes:**
  - categories: "Deleting a category does not delete the posts in that category. Instead, posts that were only assigned to the deleted category are set to the default category Uncategorized.";
  - tags: "Tag archives default to noindex until they have at least 3 published posts."
- **Server rules:**
  - Slugs are unique (generated from the name).
  - A slug change creates a 301 from the old archive URL.
  - Deleting a category moves its posts to the `uncategorized` fallback (or null) and creates a 301 from `/blog/category/{slug}` to `/blog`.

### 7.6 Authors: `/seo-admin/blog/authors`
Title "Author Profiles (E-E-A-T & Person Schema)".
- **Form** ("Add Author Profile", or "Update Author Profile" when editing, with Cancel):
  - Display Name*, Slug (optional, only when adding), Professional Job Title*;
  - Short Bio (50–600 characters, with a live counter);
  - Primary Qualification / Credential + Issued by;
  - LinkedIn or Official Profile URL → `sameAs`.
- **Table:** Author Name with `/blog/author/{slug}/` in monospace (and " — Inactive" when deactivated), Job Title, Published Articles count, "View Profile ↗".
- **Row actions:** Edit | Deactivate/Activate.

### 7.7 Media: `/seo-admin/media`
- Title "Media Library".
- Subtitle "Files are checked by their real content (not the extension) and stored by year and month. Click an image to edit its alt text, title, caption and description."
- The body is the **same `MediaBrowser` as the media frame** (7.16), embedded in a white bordered box (height `calc(100vh - 190px)`, min 520px), followed by a "Refresh library" link.
- **No "missing alt" filter, badge or warning.**
- Server rules:
  - Maximum 15 MB.
  - Trust the bytes, not the extension: sniff the real type and dimensions from magic bytes (PNG, GIF, JPEG SOF markers, WebP VP8/VP8L/VP8X, AVIF `ispe`).
  - Uploads accept JPEG, PNG, WebP and AVIF (GIF only in a migration). Anything else gets "Only JPEG, PNG, WebP and AVIF images can be uploaded."
  - Sanitise the filename and store it under `YYYY/MM/` (suffix `-2`, `-3`… on collisions).
  - Compute a sha256 checksum; an identical file returns the existing row.
  - Use the bucket's public URL; cache-control is one year.
  - Audit `media.upload|update|delete`.
  - Deleting media that is in use is refused with "This image is used in: {titles}. Remove it there first."

### 7.8 SEO Reports: `/seo-admin/seo/reports`
Title "SEO Reports", subtitle "Orphan posts, broken or redirected internal links and 404 hits (last 90 days). These checks guide editors; they do not guarantee rankings."

Tabs with counts:
- **Orphan posts**: Post link, URL.
- **Broken internal links**: Source post, Links to, Anchor, Target status ("No such post", "Not published", or an HTTP code).
- **Links to redirects**: Source post, Current link, Update to.
- **404 monitor**: Path, Hits, First seen, Last seen, and a "Create redirect" link to `/seo-admin/seo/redirects?source={path}`, which pre-fills the form.

Empty states:
- "No orphan posts. Every published post has an incoming internal link."
- "No broken internal links."
- "No internal links point to redirected URLs."
- "No 404 hits recorded."

### 7.9 Redirects: `/seo-admin/seo/redirects`
Title "URL Redirects (301 Single Hop)", subtitle "Every rule points straight at the final URL: chains and loops are refused when you save."
- **Left form:**
  - Source Path (Relative)*, placeholder "/blog/old-slug/";
  - Target URL (Relative or Absolute)*, disabled for 410;
  - HTTP Status Code: 301 Permanent (Default), 302 Temporary, 307 Temporary (Strict), 308 Permanent (Strict), 410 Content Gone;
  - Note / Reason;
  - button "Save Redirect Rule".
- **Right table:** Source Path (monospace red, with the note and "(automatic)" below), Target URL (monospace accent), Type, Hits, Delete (with confirmation).
- **Server validation:**
  - The source must start with `/`; paths are normalised (no query or hash, no trailing slash).
  - The target is followed through existing redirects for up to 10 hops.
  - Returning to a path already seen gives "This redirect would create a loop."
  - A target that already redirects gives "The target already redirects to {url}. Point this rule at the final URL to avoid a redirect chain."
  - Source paths are unique (upsert). Every change is audited and clears the proxy's redirect cache.

### 7.10 Robots.txt, AI crawlers & llms.txt: `/seo-admin/seo/robots`
Subtitle: "Controls what crawlers may fetch. Wrong rules can remove your site from Google, so every change is validated, reviewed and versioned. robots.txt is not an indexing control: use noindex for that."
1. **robots.txt editor**:
   - A line-numbered monospace textarea (at least 12 lines), a change note input, and "Review changes" (enabled when there are changes).
   - Review sends `POST /api/v1/robots-txt {content}` and gets back `{validation:{errors,dangers,warnings}, diff, final}`.
   - It shows errors (✖ red), dangers ("⚠ DANGER: …", bold red), warnings (• amber) and a line diff (+ green, − red).
   - When there are dangers, the user must type `CONFIRM`.
   - "Save and publish this robots.txt" sends `PUT {content, note, confirm}` and stays disabled while there are errors.
   - Also: "Discard", "View live ↗".
   - Note: "Disallow: /admin/, /seo-admin/ and /api/ are always added if missing."
2. **Tester**: path + user agent select (Googlebot, Bingbot, GPTBot, ClaudeBot, PerplexityBot, CCBot, Google-Extended, *) → "Allowed"/"Blocked — matching rule: …"/"— no rule matches". It tests the text in the editor, not the saved version.
3. **AI crawlers**:
   - Checkboxes "Block GPTBot / ClaudeBot / PerplexityBot / CCBot / Google-Extended".
   - Each adds or removes a `User-agent: X` / `Disallow: /` group in the editor; the user then reviews and saves.
   - Explain that Google-Extended does not affect Google Search. Never offer to block Googlebot.
4. **llms.txt (optional)**:
   - "Serve /llms.txt" checkbox + content textarea.
   - The Search Console "Search generative AI" setting: Not recorded / Include / Exclude, with the date it was recorded.
   - "Save AI & llms.txt settings" (`PUT /api/v1/settings/llms`, needs `robots.edit`).
5. **Version history**: date · user · note, an "(active)" marker, and "Restore" (`PATCH {versionId, confirm}`; the UI always asks for CONFIRM and shows the version's content).

Validation rules: 12.2.

### 7.11 Sitemaps & Indexing: `/seo-admin/seo/indexing`
Subtitle "Submission history per channel. A submission is a hint only: it never guarantees crawling, indexing, rich results or rankings."
- **XML sitemaps box:**
  - link to the sitemap index;
  - "N indexable posts listed · M published posts excluded (noindex or manually excluded)";
  - each sitemap file with its URL count, and a note.
- "Retry failed IndexNow submissions" button.
- **Table:** When, Channel, Action, URL, Status, HTTP.
- **Empty state:** "No submissions yet. IndexNow notifications appear here after you request indexing on a published post."

**Per-post IndexingPanel** (reusable):
- "Google index status:" one of Not submitted | Submitted | Accepted by a channel | Crawled by Google | Indexed (confirmed by Google) | Not indexed (per Google) | Failed | Not published.
- Last inspection: coverage, last crawl, and a warning when Google chose a different canonical.
- The disclaimer, plus buttons "Request indexing" and "Check Google status now".
- Step results (✔/✖/•), then "Open Search Console (URL copied)" and "I requested indexing in Search Console".
- Channel history (collapsible).
- **Live page check:** "Verify live page" → ✓ "The live page matches the saved SEO settings ({date})", or a ✕ list of problems.
- "Manage integrations".

### 7.12 Integrations: `/seo-admin/seo/integrations` (gsc.connect)
- **Google Search Console**:
  - **Not configured:** setup steps:
    1. create an OAuth client of type Web application;
    2. enable the Search Console API;
    3. add the redirect URI `{origin}/api/v1/integrations/gsc/oauth/callback`;
    4. set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `SEO_ENCRYPTION_KEY`, then redeploy.
  - **Status line:** "Connected as {email} · full access (can submit sitemaps)" or "· read-only", "Access expired — reconnect", or "Not connected".
  - **Buttons:** "Connect (full access)" (`webmasters` scope) and "Connect read-only" (`webmasters.readonly`).
  - **When connected:**
    - Property select: "{siteUrl} ({permissionLevel})", with "– does not cover this site" when it doesn't match;
    - "Submit sitemap now" (needs full access);
    - "Refresh sitemap status" (last downloaded, errors, warnings, pending);
    - red "Disconnect" (with confirmation; deletes the stored tokens).
  - Handle the `?connected=1` and `?error=` query messages.
- **IndexNow**:
  - "IndexNow notifies Bing and other participating engines. It is not used by Google."
  - The key file URL.
  - Checkbox "Send changed URLs to IndexNow when I request indexing".

OAuth uses PKCE + state, kept in a 10-minute encrypted httpOnly cookie scoped to the OAuth path. The scope is `openid email` plus the chosen Search Console scope. Tokens are encrypted at rest, and the refresh token mints access tokens. Google errors are turned into plain sentences.

### 7.13 SEO Settings: `/seo-admin/seo/settings` (settings.seo_global)
Subtitle "Site-wide values used for titles, social cards, organization schema and content rules. Manual values on a post always win." Sections (postboxes):
- **Titles & descriptions**: Site name; Alternate site name; Title separator (- | : · —); Post title template (variables %title% %sep% %sitename%, live preview "Sample post title | Site"); Default meta description template (optional; recommended empty).
- **Organization (schema)**: name, logo URL (≥112×112, may be relative), profile links one per line (sameAs), contact email.
- **Social & content defaults:**
  - default social image (1200×630) and X handle (`@handle`);
  - auto TOC when there are at least N H2s (0 = off, 0–20);
  - days to keep trashed posts (7–365) and minimum words for thin content (50–5000);
  - "Warn before publishing a post without a featured image";
  - trusted source domains and brand name variants (one per line each).
- **Save** sends `PUT /api/v1/settings/seo {settings, confirm:false}`.
  - If the change alters the template-driven titles or descriptions of published or scheduled posts, the server answers 409 `{needsConfirmation, impact:{titles, descriptions, examples[5]}}`.
  - The screen then shows an amber box "This will change the title of N post(s) that do not have their own SEO title." with before → after examples and "Confirm and save" / "Cancel".
  - On success: "Settings saved. Posts with a manual SEO title or description are unchanged."
- **Change history**: date · changed by.

Validation messages: "Choose a valid title separator.", "The title template must contain %title%.", "X handle must look like @yourbrand.", "Automatic TOC threshold must be a whole number from 0 to 20.", "Site name is required.", "Organization email is not valid.", "Trash retention must be 7 to 365 days.", "Minimum words must be 50 to 5000.", "{Label} must be a full http(s) URL." Settings are normalised leniently on read (a broken stored value falls back to defaults) and validated strictly on save.

### 7.14 Users & Roles: `/seo-admin/seo/users` (users.manage)
Subtitle "People appear here the first time they open SEO Admin with their admin login. Each user has one role."
- **Table:** Email ("(you)" marker, name below), Role (select; tooltip = role help), Can do (role help text), Last seen, and an Access toggle button ("Active – disable" / "Disabled – enable").
- **Saving:** `PATCH /api/v1/users {id, role?, status?}`.
- **Server rules:**
  - Only a Super Admin can change a Super Admin or grant that role (403 "Only a Super Admin can change Super Admins.").
  - Nobody can demote or disable their own account (422 "You cannot demote or disable your own account.").
  - At least one active Super Admin must remain (422 "At least one active Super Admin is required.").
  - Every change is audited as `user.update` with before/after.

### 7.15 Audit Log: `/seo-admin/seo/audit-log` (audit.read)
- Subtitle "Append-only record of content, SEO, redirect, robots and login changes."
- Filter input "Filter by action, e.g. post.publish" + Filter.
- Table (last 100): When (with the user's email below), Action, Entity (`type` + first 8 characters of the id), Role, Before → After (JSON, each side truncated to 80 characters).

### 7.16 Media frame (`MediaLibrary.tsx`: `MediaBrowser` + `MediaFrame`)
The WordPress `wp.media` modal. `MediaPicker` re-exports `MediaFrame` for the editors.

**Frame:**
- Backdrop `rgba(0,0,0,.7)` (z-index 140, so confirm modals at 150 sit above it); panel fixed at 30px from every edge (full screen ≤900px); the body does not scroll while the frame is open.
- **Title bar** (50px): h1 22px semibold (the caller sets the title: "Featured image", "Add media", "Select or Upload Media", "Add to gallery", or "Media library" by default) and a 50×50 "×" close button.
- **Footer** (60px, border-top): one right-aligned primary button whose label the caller sets ("Set featured image", "Insert into post", "Select"). It stays disabled until an item is selected.
- **Closing:** Escape closes the frame unless a confirm modal is open; so does clicking the backdrop.

**Router tabs:** "Upload files" (only with upload permission) | "Media Library" (default). The active tab is a bordered box with a white bottom edge.

**Upload files tab:**
- A centred drop zone: "Drop files to upload", "or", a "Select Files" button, "Maximum upload file size: 15 MB.".
- Several files can be dropped or chosen at once; the zone shows a dashed accent border while dragging, and "Uploading N / M…" while uploading.
- Each file's title is its filename made readable. **No alt text is asked for.**
- When done, the frame switches to the Media Library tab with the last upload selected.

**Media Library tab:**
- **Toolbar:** "Filter by type" (Images), "Filter by date" (All dates + the months that have uploads) and, on the right, "Search media" (searches filename, alt and title, 250ms debounce).
- **Grid:**
  - square tiles, `repeat(auto-fill, minmax(124px,1fr))` with a 16px gap;
  - image as cover, title (or filename) on an 85% white band at the bottom;
  - hover ring; the selected tile gets a 3px accent ring and a 24px accent check square in the top-right corner;
  - click selects or deselects, double-click confirms;
  - "Load more" pages through the results (80 per page).
- The item passed in as `selectedId` (for example the current featured image) starts selected.

**Attachment Details sidebar** (267px, `#f6f7f7`, border-left):
- Heading "ATTACHMENT DETAILS" (12px, uppercase, muted).
- Thumbnail (120px) + filename (bold), upload date, size (KB/MB), "W by H pixels", "View image" and a red "Delete permanently" (with confirmation; refused when the image is in use).
- Settings rows with the label right-aligned in a 34% column:
  - **Alt Text** (textarea) with "Learn how to describe the purpose of the image. Leave empty if the image is purely decorative.";
  - **Title**, **Caption**, **Description**;
  - **File URL:** read-only, plus a "Copy URL to clipboard" button ("Copied!").
- Fields save on blur (`PATCH /api/v1/media/{id}`), showing "Saving…" then "Saved."; read-only without edit permission.
- "Used in N post(s)."
- Empty: "Select an image to see its details."

---

## 8. Scoring engine

Two pure, browser-safe engines run live in the editor and on the server:
- **The Rank Math-style checklist and 100-mark SEO score.** Shown in the editor, the list and the dashboard.
- **The extended SEO/Readability/Technical/GEO/AEO analysis.** Stored per post; used for the GEO/AEO/readability averages and the pre-publish checks.

Common helpers:
- Strip `<script>`/`<style>` and tags, then collapse whitespace.
- Words = split on whitespace.
- Slugify = lowercase, non-alphanumerics → `-`.
- `containsPhrase` = case-insensitive, whole-word.

### 8.0 Focus keywords (Rank Math logic)
- **Count and order:** up to `MAX_FOCUS_KEYWORDS = 5`: `focus_keyword` (primary) plus up to 4 `additional_keywords`.
  - `focusKeywordList(primary, additional)` normalises and de-duplicates them case- and hyphen-insensitively, keeps the primary first, and caps the list at 5.
- **Tokens:** `keywordTokens(text)` lowercases, strips accents (NFKD), drops apostrophes, and splits on anything that is not a letter or digit.
  - "Skilled-Migration" and "skilled migration" therefore match.
  - "visa" never matches inside "visas" or "supervisa".
- **Occurrences:** `countKeywordOccurrences(text, keyword)` counts exact token-sequence matches without overlap.
- **Combined density** (what Rank Math calls "the Focus Keyword **and combination**") is `combinedKeywordDensity(plain, keywords, wordCount)`:
  - every focus keyword counts towards one total;
  - the longest keywords are matched first, and each word is counted once ("retail" inside "retail sales" is not counted again);
  - density = combined occurrences ÷ article word count × 100, rounded to 2 decimals.
  - **This number drives check a3 and its score points.** Adding secondary keywords that appear in the text raises it.
- **Per-keyword breakdown:** `analyzeKeywordDensities()` returns `{keyword, primary, occurrences, density, status, message}` for each keyword, with density = that keyword's occurrences ÷ words × 100. It is kept in `facts.densities` / `sheet.keywordDensities` for the API and tests. **It is not shown in the UI.**
- **Status bands** (`densityStatus`, `DENSITY_RANGE = {min:1, max:2.5}`): 0 → failed; below 1 → needs improvement; 1–2.5 → passed; above 2.5 → failed (stuffing). (Per-keyword secondaries: 0 → needs improvement; up to 2.5 → passed.)
- **Keyword near the title start:** `keywordNearTitleStart(title, keyword)` checks that the normalised keyword is found within the **first half** of the normalised SEO title.
- **Which checks use what:** every other keyword check (title, description, URL, intro, content, subheadings, image alt, uniqueness) uses the **primary** keyword only, as Rank Math does.

### 8.1 Checklist (`buildChecklist`): exact ids, rules and messages
Inputs:
- `focusKeyword`, `additionalKeywords`;
- `seoTitle` (effective), `metaDescription` (effective), `url` (the full public URL), `bodyHtml` (rendered);
- `keywordUsedBefore`: other non-trashed posts with the same focus keyword;
- `siteHost`;
- `featuredImage` `{url, alt}`, the post thumbnail, which **counts as an image of the post**.

**Basic SEO**
- b1 keyword in SEO title → "Hurray! You're using Focus Keyword in the SEO Title." / "Add Focus Keyword to the SEO title."
- b2 keyword in meta description → "Focus Keyword used inside SEO Meta Description." / "Add Focus Keyword to your SEO Meta Description."
- b3 keyword in URL (slugified keyword in URL, or every keyword word slugified in URL) → "Focus Keyword used in the URL." / "Use Focus Keyword in the URL."
- b4 keyword in the first 10% of body text → "Focus Keyword appears in the first 10% of the content." / "Use Focus Keyword at the beginning of your content."
- b5 keyword anywhere in body → "Focus Keyword found in the content." / "Use Focus Keyword in the content."
- b6 word count ≥600 → "Content is N words long. Good job!" / "Content is N words long. Consider using at least 600 words."

**Additional**
- a1 keyword in any H2–H6 → "Focus Keyword found in the subheading(s)." / "Use Focus Keyword in subheading(s) like H2, H3, H4, etc.."
- a2 keyword in any content `img alt` **or the featured image alt** → "Focus Keyword found in image alt attribute(s)." / "Add an image with your Focus Keyword as alt text." (score only; never a warning elsewhere)
- a3 **combined** density (8.0):
  - when it is 0: "Keyword Density is 0. Aim for around 1% Keyword Density.";
  - otherwise "Keyword Density is D, the Focus Keyword and combination appears N times.";
  - needs improvement adds " Aim for around 1% Keyword Density.";
  - failed adds " That is too high; reduce it to avoid keyword stuffing.".
- a4 URL length ≤75 → "URL is N characters long. Kudos!" / "… Consider shortening it." (no content → "Add a title and some content so the URL can be checked.")
- a5 any external link → "Great! You are linking to external resources." / "Link out to external resources."
- a6 an external link without nofollow/sponsored/ugc → "At least one external link with DoFollow found in your content." / "Add DoFollow links pointing to external resources."
- a7 any internal link (relative or same host, ignoring `#`, mailto, tel, javascript) → "You are linking to other resources on your website which is great." / "We couldn't find any internal links in your content. Add some internal links to lead the reader to relevant resources."
- a8 keyword uniqueness:
  - no keyword → "Set a Focus Keyword for this content.";
  - used 0 times → "You haven't used this Focus Keyword before.";
  - otherwise → "You've used this Focus Keyword N time(s) before, it's best to only use it once."

**Title Readability**
- t1 keyword in the **first half** of the SEO title (8.0) → "Focus Keyword used at the beginning of SEO title." / "Use the Focus Keyword near the beginning of SEO title."
- t2 the title has a sentiment word → "Your title has a positive or a negative sentiment." / "Your title doesn't contain a positive or negative sentiment word."
  - Sentiment words: best, great, easy, ultimate, complete, essential, proven, simple, free, top, worst, avoid, mistake(s), risk(s), fail/fails/failed/failure, problem(s), hard, costly, common, need, should, never, always, must.
- t3 the title has power words → "Your title contains N power word(s). Booyah!" / "Your title doesn't contain a power word. Add at least one."
  - Power words: complete, ultimate, proven, essential, guide, best, new, free, easy, secret, fast, guaranteed, official, updated, simple, top, step, powerful, amazing, effective.
- t4 digit in title → "Your SEO title contains a number." / "Your SEO title doesn't contain a number."

**Content Readability**
- c1 TOC present (TOC placeholder, "table of contents", class `toc` or id `toc`) → "You seem to be using a Table of Contents to break-down your text." / "You don't seem to be using a Table of Contents to break-down your text."
- c2 every `<p>` ≤120 words → "You are using short paragraphs." / "At least one of your paragraphs is long. Consider using short paragraphs." (no paragraphs → "Add some content with short paragraphs.")
- c3 img/video/iframe or YouTube/Vimeo link **or a featured image** → "Your content contains images and/or video(s)." / "You are not using rich media like images or videos."

Each check may carry a `tip` shown in the "?" tooltip.

### 8.2 100-mark SEO score (`scoreSeo`): the number shown everywhere
Categories and points. Each item earns full points, partial points (`round(max/2)`), or 0.

**Basic SEO (30):**
- keyword in SEO title 5 (b1); in meta description 5 (b2); in URL 4 (b3);
- in first paragraph 4 (the first `<p>` contains the keyword, or b4);
- in content 4 (b5); keyword in an H2/H3 4;
- content length 4 (≥600 words full, ≥300 partial).

**Additional SEO (30):**
- keyword density 5 (a3 passed full, needs improvement partial);
- keyword in image alt 4 (a2);
- internal linking 5 (a7); external linking 5 (a5);
- relevant images 3: full when a content image **or the featured image** has alt; partial when any image or a featured image exists;
- short URL 3 (≤75 full, ≤100 partial); keyword uniqueness 5 (a8).

**Title Readability (15):**
- power word 4 (t3); number 3 (t4); sentiment 3 (t2);
- keyword at beginning 5 (t1 full; keyword anywhere in the title partial).

**Content Readability (15):**
- TOC 4 (c1); short paragraphs 4 (c2); images/video 4 (c3);
- easy-to-read structure 3: full when H2–H4 count ≥ max(2, floor(words/400)) and there is a list, or fewer than 300 words, or 2+ extra subheadings; partial with at least one subheading.

**Technical & Linking SEO (10):**
- appropriate Article schema 3 (automatic schema not disabled);
- mobile-friendly formatting 2 (no `<font>/<marquee>/<center>` and no fixed widths ≥1000px);
- working links 2 (no stored link with status ≥400);
- indexability & canonical 3: 2 points unless noindex, plus 1 when the canonical is empty or a valid https URL.

**Rules:**
- If the body has no words and no image, every category scores 0.
- Grade: ≥90 Excellent, ≥80 Very Good, ≥70 Good, ≥60 Needs Improvement, else Poor.
- Bands used in lists, filters and the dashboard: good ≥80, ok 60–79, poor <60, "No Data" when not analysed.

### 8.3 Extended analysis (`runSeoAnalysis`, config v1 weights)
**Overall and thresholds:**
- Overall weights: basic 40, additional 25, readability 20, technical 15. GEO and AEO scores (0–100) are separate.
- Thresholds:
  - word count: good 800, min 300;
  - keyword density: 0.5–2.5 (stuffing 3.0);
  - Flesch reading ease: ≥60 good, ≥40 ok;
  - average sentence length: ≤20 good, ≤25 ok;
  - long sentences ≤25%, paragraph ≤150 words, passive voice ≤10%.
- Each check returns `{id, name, status: passed|needs_improvement|failed|not_applicable, pointsEarned, maxPoints, message, fixAdvice}`. needs_improvement earns half the points; not_applicable earns full.
- **Basic**:
  - B1 keyword in SEO title (12; a partial word match earns half);
  - B2 keyword in the first half of the title (6, uses `keywordNearTitleStart`);
  - B3 keyword in meta description (10; an empty description earns half);
  - B4 keyword tokens in slug (8; ≥50% earns half);
  - B5 keyword in first 10% (10); B6 keyword in H1/custom H1 (10);
  - B7 keywords in subheadings (8; >75% counts as stuffing and earns half);
  - B8 keyword distribution across sections (6, 600+ words);
  - B9 density (10), using the **combined** density of all focus keywords;
  - B10 content length (10: ≥800 full, ≥300 half, else failed "thin");
  - B11 image alt coverage (5); B12 keyword in an image alt (5; >50% of alts counts as over-optimisation).
- **Additional**:
  - A1 internal links present (12); A2 internal link volume vs length (8);
  - A3 external links present (10); A4 external link authority = links to trusted domains from Settings or .gov/.edu (8); A5 external link count reasonable (4);
  - A6 TOC for 1500+ words or 4+ sections (8);
  - A7 unique SEO title across published posts (12); A8 unique meta description (10);
  - A9 descriptive slug of 3–6 words (10); A10 no keyword cannibalisation (8);
  - A11 SEO title length (5); A12 meta description 120–160 characters (5).
- **Readability**:
  - R1 Flesch reading ease (20); R2 average sentence length (15); R3 long-sentence ratio (10);
  - R4 paragraph length (15); R5 passive voice (10); R6 phrase variety (10);
  - R7 introduction of 40–200 words before the first H2 (10);
  - R8 conclusion section for 800+ words (5); R9 a subheading at least every 300 words (5).
- **Technical**:
  - T1 indexability (15); T2 canonical https (10); T3 exactly one H1 (10);
  - T4 heading hierarchy without skips (8); T5 non-empty, unique headings (4);
  - T6 structured data valid (12); T7 unique meta tags (6);
  - T8 featured image **≥1200px wide** (8; alt is not required);
  - T9 responsive images (8); T10 link health (7); T11 slug format (4);
  - T12 sitemap inclusion (4); T13 social card metadata (4).
- **GEO**:
  - G1 factual claims supported (14); G2 authoritative references (10);
  - G3 author credentials, E-E-A-T (10); G4 organization authority (6);
  - G5 transparent datelines (8); G6 content freshness vs the review interval (8);
  - G7 entity clarity (10); G8 brand name consistency vs the Settings variants (6);
  - G9 contextual internal links (8); G10 descriptive headings (6); G11 clear definitions (5);
  - G12 first-hand insight (5); G13 structured sections (4).
  - Also derive qualitative dimensions, each rated strong/partial/weak: factually supported, properly structured, answer oriented, entity rich, contextually relevant, supported by references.
- **AEO**:
  - Q1 primary question defined (15); Q2 direct quick answer / answer summary (15);
  - Q3 related questions (12); Q4 concise answer structure (12);
  - Q5 FAQ section (8); Q6 question-based headings (8); Q7 definitional clarity (10);
  - Q8 step-by-step process (10, only when the question or title is "how…");
  - Q9 the visible answer matches the summary (10).
- **Also return:** wordCount, readingTimeMin, fleschReadingEase and the per-group checks.
- **Helpers:** `calculatePixelWidth(text, scale)` (per-character Arial 20px widths) and a Flesch syllable estimate.

### 8.4 Storing scores
- **`refreshAnalysis(postId)`** renders the saved post exactly as the editor does: the same effective title, description and URL, **all focus keywords** and the featured image. It runs both engines and upserts `seo_analysis`:
  - `overall` = the 100-mark total;
  - `basic`, `additional`, `technical` = category percentages;
  - `readability` = (title + content readability) percentage;
  - `geo`, `aeo` from the extended analysis;
  - `checks` = the score sheet + the extended groups;
  - `config_version = SCORE_VERSION`.

  It also stores the schema validation result on `seo_post_schema`. Run it after every create, update and publish.
- **`backfillMissing(ids)`** re-indexes links and re-scores posts whose score is missing or older than `SCORE_VERSION`.
  - **Bump `SCORE_VERSION`** (an integer constant in `seo-score.ts`) **every time a scoring rule changes**, so stored scores recompute.
  - `backfillAllMissing(40)` runs before the dashboard.

---

## 9. Post lifecycle and business rules

**Statuses**: draft → pending_review → scheduled → published → unpublished → trashed (with `prior_status`).

**Create** (`POST /api/v1/posts`, `post.create`):
- **Slug:** the one provided, or generated from the title (lowercase, non-word characters stripped, spaces → `-`, `--` collapsed, max 150). It is made unique among non-trashed posts **and existing tombstones** by appending `-2`, `-3`, …
- **Reserved slugs:** `feed`, `page`, `author`, `category`, `tag`, `admin`; these get `-post` appended.
- Render the blocks to sanitized HTML and compute the word count and reading time.
- **Defaults:** authors default to the current user's author profile, else the first active author. The primary category defaults to the first selected one.
- Insert the child rows, create revision 1 (`create`), audit `post.create`, re-index links and score.
- Users without `seo.edit_advanced` or `schema.edit_custom` cannot set those fields.

**Update** (`PATCH /api/v1/posts/{id}`):
1. Trashed posts must be restored first (409). Check the object permission `canEditPost`.
2. **Edit lock:** another user's fresh lock refuses the save with 423.
3. **Restricted fields:** authors (without `seo.edit_advanced`) keep the stored robots, canonical and sitemap values; without `schema.edit_custom` the stored custom JSON-LD is kept.
4. **Canonical:** must be absolute http(s), with no `#fragment`, and never `javascript:`/`data:`. Otherwise 422 "Canonical URL must be an absolute https:// URL." (and similar).
5. **Version check:** a body `version` that differs from the current one gives 409 `{error:'version_conflict', current_version}`. The UPDATE also filters on the version.
6. **Custom HTML:** custom HTML blocks changed by a non-admin give 403.
7. **Slug change:** pick a unique slug. **If the post is published** (`redirectOnSlugChange`):
   - delete any redirect whose source is the new path;
   - point redirects that targeted the old path at the new one;
   - upsert a 301 old → new ("Automatic redirect created on slug change").
8. `modified_at = now()` unless `minor_update` ("Lock Modified Date").
9. **Stored values:** the effective title (manual, else template) and effective description (manual, else description template, else empty) are stored with hashes for duplicate detection. Noindex forces `sitemap_include = false`.
10. Version + 1, a revision (`update` or `minor_update`) with a full snapshot, audit with before/after summaries, re-index links, re-score. Return `{post, version}`.

**Pre-publish checks** (`runPrepublishChecks`):
- **Blocking:**
  - empty title / custom H1 (`title_empty`), empty slug (`slug_empty`);
  - an FAQ item with an empty question or answer (`faq_empty_item`), a step with an empty description (`steps_empty_item`);
  - an invalid canonical (`canonical_invalid`), or a canonical pointing at a same-site page that is not published and indexable (`canonical_target_invalid`).
- **Warnings:**
  - the body is empty; there are empty heading blocks;
  - the featured image is missing (only if required in Settings) or narrower than 1200px;
  - no author;
  - the canonical points to another same-site URL (`canonical_elsewhere`) or another domain (`canonical_cross_domain`);
  - a duplicate SEO title, meta description or focus keyword, naming the conflicting post's title;
  - nofollow is set; schema validation errors or warnings;
  - SEO score below 60 ("SEO score is N (Poor). Review the checklist.");
  - the focus keyword or meta description is missing; noindex is set; readability is low.
- **Never a warning about alt text** (no `featured_no_alt`, no `images_no_alt`).
- Result: `{blocking, warnings, canPublishWithAck: blocking.length === 0}`.

**Publish** (`POST /publish {acknowledge_warnings}`, `post.publish`):
- Blocking errors → 422 with both lists.
- Warnings that are not acknowledged → 409 with `can_publish_with_ack: true`.
- Otherwise:
  - set `published`, keep the first `published_at`, set `modified_at`, clear `scheduled_at`;
  - version + 1; revision `publish`; an outbox row `post.published`;
  - audit (`post.publish`, or `post.published_late` from the scheduler).
- After publishing, run the side effects (section 15).

**Schedule** (`POST /schedule {publish_at}`):
- The time must be at least 2 minutes in the future ("Scheduled date must be in the future (at least 2 minutes ahead).").
- Set status `scheduled` and `scheduled_at`. Any older pending schedule job is superseded, and a new `post.scheduled_publish` job becomes available at that time. Audit.

**Submit for review** (`POST /submit-review`): status `pending_review`, audit.

**Unpublish** (`POST /unpublish {behavior:'404'|'410'|'301', redirect_target}`):
- A 301 needs a target ("Redirect target is required when choosing a 301 redirect.").
- The target must be another live page:
  - not the post itself ("A post cannot redirect to itself.");
  - published, if it is internal ("The redirect target must be a published page.");
  - not itself redirecting ("The redirect target itself redirects. Point to the final URL to avoid a redirect chain.").
- Set `unpublished` plus the behaviour. For a 301, upsert the redirect. Audit, then run the "post removed" side effect.

**Trash** (`POST /trash {behavior:'410'|'301', redirect_target}`):
- `prior_status = status`, status `trashed`, set `trashed_at` and `trashed_by`.
- An optional 301 applies only if the post was published. The edit lock is released. Audit.
- The public URL then answers 410 (or 301).

**Restore** (`POST /restore`): only from the Trash. A post that was published or scheduled comes back as `unpublished`, so it is republished deliberately; others return to their prior status. The slug is checked again for uniqueness. Audit.

**Duplicate** (`POST /duplicate`):
- Creates "Copy of {title}" with slug `{slug}-copy` (made unique).
- Copies the body, featured image, categories, tags, authors, references and schema options.
- **Clears** the focus keyword, additional keywords, SEO title, meta description and canonical; robots index/follow are on. Then opens the copy.

**Permanent delete** (`DELETE /api/v1/posts/{id} {confirm}`):
- `confirm` must be `DELETE` or the exact title.
- If the post was ever published, insert a tombstone for its path (410) so the URL keeps answering 410 and the slug is not silently reused.
- Delete the post (cascade) and its media usage rows. Audit.

**Trash retention**: a daily job permanently deletes trash older than Settings → retention days, writing tombstones. Media files are never deleted.

**Revisions:**
- Every create, update and publish adds `revision_no = max + 1` with a snapshot.
- `GET /revisions` lists `{id, revision_no, action, created_at, created_by_name}`.
- `GET /revisions/{no}` returns `{restorable, editorPayload}`.
- Restoring never saves or publishes.

**Autosave**: one row per (post, user); `GET` returns `{snapshot, saved_at}`.

**Edit lock**: section 7.4.7; a lock is stale after 2 minutes without a heartbeat.

---

## 10. Content model, rendering and sanitization

- **Source of truth:** `body_json = { blocks: [{ type, data }] }`.
- **Rendering on save:** `renderBlocksToHtml(blocks)` returns `{ html, wordCount, readingTimeMin, headings[] }` and fills `body_html`.
- **Block rendering:**
  - paragraphs `<p>`; headings H2–H4 with unique ids (`slugifyHeading`, then `-2`, `-3`…); lists; tables with `<caption>` and `<th scope>`;
  - figures with `loading="lazy" decoding="async"`; quotes with `<cite>`; callouts `<aside class="callout callout-{tone}">`; key takeaways;
  - **FAQ** = an H2 section with H3 questions and visible answers, so it joins the outline and the TOC;
  - steps as an ordered list; code `<pre><code>`; video as a link; divider `<hr>`; button as a link.
  - **TOC block:** renders `<!-- TOC_PLACEHOLDER -->`, then replaced by `<nav class="toc"><p class="toc-title">Table of Contents</p><ol class="toc-list"><li class="toc-item toc-level-N"><a href="#id">…</a></li></ol></nav>` built from the H2/H3s (removed when there are none).
  - **raw_html blocks** (classic body and imported content) are sanitized the same way, and their H2–H4 get ids so they join the TOC.
- **Sanitizer:** a zero-dependency allowlist that works on server and browser.
  - Allowed tags: p, h2, h3, h4, ul, ol, li, a, strong, em, u, s, code, pre, blockquote, cite, figure, figcaption, img, picture, source, table, thead, tbody, tr, th, td, caption, br, hr, sup, sub, nav, section, aside, details, summary, span, div, time.
  - Aliases: b→strong, i→em, strike/del→s, h1→h2, h5/h6→h4.
  - Removed together with their content: script, style, iframe, object, embed, form, noscript, template, svg, math, textarea, select, button.
  - Allowed attributes: href, src, srcset, sizes, alt, width, height, loading, decoding, title, id, class, rel, target, scope, colspan, rowspan, datetime, data-nosnippet, aria-*, tabindex, role (start/type only where valid).
  - URL protocols: http, https, mailto, tel, or relative. Check after decoding entities and stripping control characters.
  - `target=_blank` forces `rel` to include `noopener`.
  - Stray `<`/`>` in text are escaped.
- **Escape helpers:** `escapeHtml`, `escapeAttr`, and `escapeJsonLd`, which escapes `<`, `>` and `&`.
- **Public article rendering** (`prepareBody`):
  - adds an automatic TOC before the first H2 when Settings → auto TOC is above 0, the post has at least that many H2s, and it has no TOC of its own;
  - rewrites content images on the storage host to responsive Next image-optimizer URLs (`/_next/image?url=…&w=640|828|1200`);
  - runs the site's keyword auto-linker if it has one.

---

## 11. Public SEO output (what the panel controls)

### 11.1 Head tags (`renderSeoHead`, returns Next `Metadata` and an HTML string)
- **Title** (`title: { absolute }`): the manual SEO title, else the Settings template (`%title% %sep% %sitename%`).
- **Meta description:** the manual one, else the description template if set, else **no tag**. The excerpt is never used as the meta description.
- **Canonical:** the manual canonical, else `{SITE_URL}/blog/{slug}` (or the legacy path). **No trailing slash.**
- **Robots:** **one** `robots` meta tag carrying everything, in the format `index, follow, max-video-preview:-1, max-image-preview:large, max-snippet:-1`.
  - `noindex`/`nofollow` replace index/follow; `nosnippet` replaces max-snippet; `noimageindex`, `notranslate` and `noarchive` are added when set.
  - **Do not** split the preview directives into a separate googlebot tag.
  - Previews are always `noindex, nofollow`.
- **Open Graph:**
  - `og:locale en_US`, `og:type article`;
  - `og:title`: the custom value when "use SEO values" is off, else the SEO title;
  - `og:description`: custom, else the meta description, else the excerpt;
  - `og:url` (= canonical), `og:site_name`;
  - `og:image`: the featured image's absolute URL, else the Settings default social image, else the logo. Width 1200, height 630, alt = override, else the media alt, else the title;
  - `article:published_time`, `article:modified_time`, plus authors and section.
- **Twitter:** `twitter:card` (default `summary_large_image`), `twitter:site`/`creator` (the Settings handle), `twitter:title` (custom, else the OG title), `twitter:description`, `twitter:image`.
- **JSON-LD:** one `@graph` (11.2).

### 11.2 Schema graph (`buildSchemaGraph`)
Nodes use absolute `@id`s:
- **Organization** `{SITE_URL}/#organization`: name, legalName, url, logo ImageObject, sameAs, email, telephone.
- **WebSite** `{SITE_URL}/#website`: name, alternateName, url, publisher.
- **ImageObject** `{url}#primaryimage`.
- **BreadcrumbList** `{url}#breadcrumb`: **Home → Blog → Post**, with no category level. The last item uses the breadcrumb title override and has no `item` URL.
- **WebPage** `{url}#webpage`: url, name, description, primaryImageOfPage, breadcrumb, isPartOf, inLanguage, dates.
- **Authors:**
  - each real author is a **Person** `{SITE_URL}/blog/author/{slug}#person` with jobTitle, description, sameAs, hasCredential and worksFor;
  - **the shared editorial byline (slug `editorial-team`) is not a Person**: the article's author is `{ "@type": "Organization", name, url: SITE_URL }`;
  - a single author is a single object, not an array.
- **The Article node:**
  - `@type` = the chosen article type (BlogPosting, Article or NewsArticle);
  - **`@id` = `{url}#richSnippet`** (Rank Math's id);
  - `headline` (headline override, custom H1 or title, max 110 characters), `description`, `image` [url];
  - `datePublished`, `dateModified`, `author`, `publisher`, `mainEntityOfPage`, `isPartOf`;
  - **`articleSection`** = all non-"uncategorized" category names, **alphabetical, joined with ", "**;
  - **`keywords`** = all focus keywords **joined with ","** (no space);
  - `wordCount`, `inLanguage`, and `about` (the primary entity as a Thing with sameAs).
- **FAQPage** `{url}#faq`: when enabled and the post has FAQ blocks.
- **HowTo** `{url}#howto`: when enabled and the post has Steps blocks.
- **Custom JSON-LD** is added (`custom_mode: add`) or replaces nodes of the same types (`replace`).
- `disable_auto` turns the automatic graph off.

**On the public post page**, drop the Organization and WebSite nodes from the printed graph when the root layout already prints them site-wide under the same `@id`s; the article still references them. Keep them in the graph used for validation and the "Preview SEO head".

**Author archive** (`/blog/author/{slug}`):
- `ProfilePage` whose `mainEntity` is the same entity type as the byline: an Organization (`parentOrganization` → the site org) for `editorial-team`, otherwise a Person (`worksFor` → the site org).
- Archive title: "{name}, {job title}", but only when the name does not already contain the job title.

**`validateSchemaGraph` errors and warnings** (used by the Schema tab, pre-publish and live verification):
- The root must be an object with `@context` https://schema.org; every node needs `@type`; `@id`s must be unique and absolute; dates must be ISO 8601 with a timezone.
- **Article:** needs headline (warn above 110 characters), author, datePublished and image (absolute; warn with fewer than 3 crops). Warn without dateModified, publisher or mainEntityOfPage. More than one Article-type node is an error.
- **WebPage/WebSite** need an absolute url; **ImageObject** an absolute url.
- **Organization:** warn when the logo is missing; a relative logo is an error.
- **Person** needs a name.
- **BreadcrumbList:** at least 2 items, positions 1..n, absolute item URLs except the last.
- **FAQPage:** at least 2 questions, each with a name and an answer. **HowTo:** warn below 3 steps.
- Warn when there is no Article, WebPage or WebSite node.

`validateCustomJsonLd(text)` parses and validates custom JSON-LD before it is saved.

### 11.3 Live verification
- **When it runs:** after a publish or update, the post is queued in `seo_live_verifications` (due in 1 minute). The cron, or the "Verify live page" button, fetches the live URL with a Googlebot user agent.
- **What it checks:**
  - the status is 200;
  - there is exactly one `<title>`, one canonical and one `<h1>`;
  - the live title, description, canonical and robots index state match the saved values;
  - no description is printed when none is saved;
  - the JSON-LD is valid and an article node with `{url}#richSnippet` exists;
  - an indexable post is present in the post sitemap.
- **Results:** `{ok, problems[]}`, available through `GET/POST /api/v1/posts/{id}/verify`.

### 11.4 Public routes and pages
- **Index:**
  - `/blog` is page 1; `/blog/page/N` serves pages 2+ (`/blog/page/1` → permanent redirect to `/blog`); the proxy 308-redirects the old `/blog?page=N` there.
  - 9 posts per page. A page past the end (Supabase `PGRST103`) is an empty page and returns 404, not 500.
  - Page titles: "Business Technology Blog" / "… - Page N" (adapt the label per site). The H1 shows "Page N" on later pages.
  - CollectionPage + ItemList JSON-LD; the RSS feed is linked as an alternate.
- **Post `/blog/{slug}`:**
  - ISR with `revalidate = 300`; `generateStaticParams` covers all public posts; `dynamicParams` stays on.
  - Unknown slug: record the 404 with `after()` and call `notFound()`. Don't read `headers()` in this page.
  - Visible breadcrumb: Home / Blog.
  - Shows the categories line, H1 (custom H1 or title), byline (author links; `{{EDITORIAL_AUTHOR}}` when there is no author), "Published {date}", "Updated {date}" (only when `show_updated_date` is on and the post was modified more than a day later) and "Reviewed by …".
  - Then the featured image (priority), the article, the References list, the CTA and related reading.
- **Archives** `/blog/category/{slug}`, `/blog/tag/{slug}`, `/blog/author/{slug}` (48 posts each, ISR):
  - **category:** noindex when empty, when it is `uncategorized` or when `robots_index` is off;
  - **tag:** noindex until it has 3 published posts;
  - **author:** noindex when it has no posts.
- **Feed** `/blog/feed`: RSS 2.0 of the latest 20 posts.
- **Preview** `/preview/{id}`: force-dynamic; signed-in SEO users only (otherwise redirected to the login page); a yellow "Preview" banner; noindex metadata. The proxy adds `X-Robots-Tag: noindex, nofollow` and `Cache-Control: private, no-store`.
- **Caching** (`public-blog.ts`):
  - every read goes through `blogCache(fn, key, {tags:['seo-blog'], revalidate:300})`. It wraps `unstable_cache` at runtime but **calls the database directly during `next build`** (`NEXT_PHASE === 'phase-production-build'`), so a restored `.next/cache` can never prerender stale posts;
  - **version the cache keys** (`seo-blog-v2-…`) whenever their shape changes;
  - every content change calls `revalidateTag('seo-blog','max')` and `revalidatePath('/blog','layout')`, plus the sitemaps and the feed.

---

## 12. Technical SEO

### 12.1 Sitemaps
- **Keep the site's classic `/sitemap.xml`** (`app/sitemap.ts`), the one already submitted to Search Console. It lists every static path (from `lib/sitemap-static.ts`) plus every published, indexable blog post with its `lastModified`.
- **The Rank Math set:**
  - `/sitemap_index.xml` lists `post-sitemap1.xml`, `pages-sitemap.xml`, `category-sitemap.xml`, `tag-sitemap.xml` and `author-sitemap.xml`, with lastmod = the latest post `modified_at`.
  - The post sitemap holds only published posts with `robots_index` and `sitemap_include`, using the canonical path. The category, tag and author sitemaps hold only indexable archives that have posts (tags need 3 or more).
- **For the Indexing screen:** `GET /api/v1/sitemaps` returns `{index, files:[{name, urls}], excludedPublishedPosts, note}`.

### 12.2 robots.txt
- **Serving:** `app/robots.txt/route.ts` (force-dynamic, cached for 1 hour) serves the active `seo_robots_txt_versions` row. Delete any old `app/robots.ts`.
- **Non-production hosts** (anything that is not `{{SITE_URL}}` or its www form, in production builds) always get `User-agent: *` / `Disallow: /`.
- **Default and seed:** the site's previous rules plus `Disallow: /seo-admin/` and `/preview/`, and `Sitemap:` lines for both `/sitemap_index.xml` and `/sitemap.xml`. On bshsolutions.net that meant also keeping the `Allow: /admin/login`, `/portal/login`, `/team/login` and team-photo `Allow` lines, and the `/admin/`, `/portal/`, `/team/`, `/f/` and `/api/` disallows. **Carry the target site's existing rules over verbatim.**
- **Validation:**
  - **Errors:**
    - the file is larger than 500 KiB;
    - a non-comment line is not `Directive: value` with a known directive (User-agent, Allow, Disallow, Sitemap, Crawl-delay);
    - an Allow or Disallow comes before any User-agent;
    - a Sitemap URL is not absolute.
  - **Warnings:** Crawl-delay ("ignored by Google"); Googlebot or Bingbot blocked from the whole site; a published noindex post that robots.txt blocks, so Google cannot see the noindex.
  - **Dangers** (they need CONFIRM): all crawlers blocked from `/`; Googlebot blocked from `/blog`, `/blog/example-post`, `/_next/static/…` JS/CSS, `/media/…` or `/uploads/…`.
  - `Disallow: /admin/`, `/seo-admin/` and `/api/` are always added to the `*` group when missing.
- **Rule tester:** implements Google's matching:
  - the most specific agent group wins, falling back to `*`;
  - the longest matching rule wins, and Allow wins a tie;
  - `*` and `$` wildcards work.
- **Saving** creates a new active version (older ones become inactive) with the note and the user; audit `robots.edit` / `robots.rollback`.

### 12.3 Redirects, 410s and 404s (`proxy.ts` + `proxy-routing.ts`)
The proxy matcher skips `api`, `_next` and any path with a file extension, plus `/api/admin` if the host uses it. For pages, in this order:
1. **`/seo-admin/*`:** session refresh, gate and headers (3.2).
2. **`/preview/*`:** session refresh plus the noindex/no-store headers.
3. **Every other public path** (skipping `/admin`, `/portal`, `/team`, `/preview`, `/f/` and other private prefixes):
   - **Scheduler:** on `/blog*`, schedule `tickScheduler()` with `after()`.
   - **Lowercase slugs:** an uppercase `/blog/{slug}` gets a 301 to the lowercase path.
   - **Redirect map:** load it (exact + regex rules, gone paths). It is cached per instance for 60 seconds with **stale-while-revalidate**: after the first load a stale map is returned at once and refreshed in the background, so visitors never wait on the database.
   - **Matching rule:** count a hit (fire-and-forget RPC); 410 → the 410 page; 451 → a plain 451; otherwise redirect with the stored code, keeping the query string.
   - **Gone paths:** tombstones, trashed posts and unpublished-410 posts → **410 Gone** HTML (noindex, cached 5 minutes). A trashed post whose slug is now used by a live post is not treated as gone.
   - **Database errors** fall through to the normal page.
4. Blog 404s are aggregated per path per day in `seo_not_found_daily`; the report shows the last 90 days.
5. Static redirects in `next.config` (www → apex, old domains) stay where they are.

---

## 13. Internal links

- **Index:** `reindexPostLinks(postId)` parses `<a href>` from the saved HTML.
  - It normalises URLs (removes the hash and tracking params, lowercases the host, drops `www`, drops the trailing slash) and marks each link internal or external.
  - It resolves internal targets to post ids (by `/blog/{slug}` or legacy path) and stores the anchor text and rel.
  - It keeps the last link-check status for unchanged URLs.
  - It runs after every save. `POST /api/v1/links/rebuild` rebuilds everything.
- **Orphans:** published posts with no incoming internal link from another published post.
- **`GET /api/v1/posts/{id}/links`** returns `{incoming, outgoing, suggestions}`.
  - **Candidates:** published, indexable posts that are not already linked.
  - **Score:** 5 × Jaccard of the title + focus-keyword tokens, + 2 for the same primary category, + the number of shared tags, + 1 if the candidate is an orphan, + 1 if it is pillar content.
  - Keep candidates scoring ≥1 and return the top 10, with a reason and the candidate anchor texts already present in the body.
- **`GET /api/v1/posts/{id}/duplicates`:** near-duplicate posts by 3-word-shingle Jaccard similarity ≥40%, shown as "Similar content".
- **External link checker** (cron, 60 links per run, oldest checked first):
  - HEAD, falling back to GET on 403/405/501, with an 8 s timeout and no automatic redirect following;
  - an **SSRF guard** resolves DNS and skips private, loopback and link-local addresses, plus `.local`/`.internal` hosts;
  - it stores `last_status` and the redirect target.
  - Broken internal links and links to redirected URLs feed the Reports screen and the "Working links" score item.

---

## 14. Indexing integrations

- **IndexNow:**
  - The key is generated once (32 hex characters) and stored in the `indexing` settings.
  - It is served at `/{key}.txt` through a `next.config` rewrite `"/:key([a-f0-9]{32}).txt" → "/api/v1/indexnow-key/:key"`.
  - `submitToIndexNow(urls)` posts to `https://api.indexnow.org/indexnow` with `keyLocation` and records every attempt in `seo_indexing_submissions` (channel `indexnow`).
  - Failed submissions retry after 30 minutes, up to 5 attempts.
  - It is switched on and off in Integrations.
- **Google Search Console:**
  - OAuth (PKCE, state cookie) with the `webmasters` (full) or `webmasters.readonly` scope; credentials are encrypted.
  - List the properties and mark whether each covers `{SITE_URL}` (including `sc-domain:`), then select one.
  - Submit the sitemap (full access only, at most once per 10 minutes).
  - Refresh the sitemap status: last downloaded, errors, warnings, pending.
  - URL Inspection per post, stored in `seo_index_inspections`.
  - Search Analytics sync (page × date, last 30 days, `/blog/` pages) into `seo_search_performance_daily`.
  - After a publish, update or unpublish, resubmit the sitemap (best effort).
- **Request indexing** (`POST /api/v1/posts/{id}/indexing/request`):
  1. Refuse a post that is not indexable (unpublished, noindex, or canonical elsewhere) with the reasons (422).
  2. Rate limit: one user request per URL per hour (429 "Indexing was already requested for this URL in the last hour.").
  3. Then run the steps, reporting each as done, failed or skipped:
     - Indexability check.
     - Search Console sitemap. When skipped: "Connect Search Console with full access to submit sitemaps."
     - IndexNow. When skipped: "IndexNow is turned off."
     - "Request in Google Search Console", always skipped with "Open the link below and press "Request indexing" (Google offers no API for this)."
  4. Return `{steps, url, inspectLink}`.
  5. `{manualRequested:true}` records a `gsc_manual` submission: "Manual request recorded. Google index status stays unchanged until an inspection confirms it."
- **Status ladder** for a post: not submitted → submitted → accepted → crawled → indexed / not_indexed / failed. "Indexed" only comes from an inspection verdict PASS.
- **Inspection cadence** (cron, budget 40 per run): posts never inspected; posts changed in the last 14 days and last inspected more than 20 hours ago; posts last inspected more than 30 days ago. Newest changes go first; stop on quota errors.

---

## 15. Background jobs and cron

- **Outbox:** jobs live in the `seo_scheduled_jobs` table and are claimed atomically with `seo_claim_job()`.
- **`GET /api/cron/seo-scheduler`:**
  - Auth: header `Authorization: Bearer {CRON_SECRET}` (the secret must be at least 16 characters; constant-time compare), or `?secret=` for manual runs.
  - It runs these steps in order, each isolated so one failure doesn't stop the others:
    1. **Publish due scheduled posts:**
       - first create jobs for overdue scheduled posts that have none;
       - skip any post that is no longer scheduled;
       - publish with the warnings acknowledged, acting as the post's creator;
       - audit `post.published_late` when it is ≥2 minutes late;
       - on error, retry in 10 minutes up to 3 attempts, then mark the job `failed` (audit `post.schedule_failed`).
    2. Search Console maintenance: sitemap status, inspections, analytics.
    3. Live verifications that are due (10).
    4. External link check (60).
    5. Purge expired trash.
    6. Retry failed indexing submissions (20).
  - It returns a JSON summary.
- **Hosting:**
  - On Vercel Hobby, crons run at most daily. Call `runSeoScheduler()` from the site's existing daily cron (isolated, so its errors never hide the other results).
  - Point an external pinger (for example cron-job.org every 5–10 minutes) at `/api/cron/seo-scheduler`.
- **Without a frequent cron:** `tickScheduler()` (throttled to once a minute per instance, never throws) is called with `after()` from the admin layout and from blog requests in the proxy, so schedules still fire on time.

---

## 16. Audit log

- **Writing:** `logAudit({ actorId, actorRole?, action, entityType, entityId?, beforeState?, afterState?, ip, userAgent })` inserts one row.
  - The IP is stored as a salted sha256.
  - Keys password, password_hash, mfa_secret_enc, encrypted_payload, token, csrf_token, authorization, secret, api_key, key, access_token and refresh_token (and any key containing "secret" or "password") are recursively replaced with `[REDACTED]`.
  - It never throws; a failed write is logged.
- **Rows are never updated or deleted** (a database trigger enforces this).
- **Action names:**
  - **posts:** `post.create`, `post.update`, `post.publish`, `post.schedule`, `post.submit_review`, `post.unpublish`, `post.trash`, `post.restore`, `post.duplicate`, `post.delete_permanent`, `post.published_late`, `post.schedule_failed`, `post.lock_takeover`, `post.bulk_{action}`;
  - **redirects:** `redirect.create|update|delete`;
  - **robots:** `robots.edit`, `robots.rollback` (entity `robots_txt`);
  - **settings:** `settings.seo_update`, `settings.{key}_update`;
  - **taxonomies and authors:** `category.create|update|delete`, `tag.create|update|delete`, `author.create|update`;
  - **media:** `media.upload|update|delete`;
  - **users and integrations:** `user.update`, `integration.gsc_connect|gsc_disconnect|gsc_property|indexnow_toggle`;
  - **indexing:** `indexing.indexnow_submit`, `indexing.manual_request`;
  - **other:** `links.rebuild`, `auth.logout`;
  - **WordPress migration:** `wordpress.import_taxonomies`, `wordpress.import`.

---

## 17. REST API reference (`/api/v1`, JSON)

| Route | Methods | Permission |
|---|---|---|
| auth/logout | POST | — |
| auth/me | GET (user + permissions; used by the media frame) | session |
| posts | GET (filters: status, q/search, paged/limit/offset, category_id, …), POST | post.read / post.create |
| posts/{id} | GET, PATCH, DELETE (permanent, `{confirm}`) | post.read / post.edit + object rule / post.delete_permanent |
| posts/{id}/publish | POST `{acknowledge_warnings}` | post.publish |
| posts/{id}/schedule | POST `{publish_at}` | post.publish |
| posts/{id}/unpublish | POST `{behavior, redirect_target}` | post.publish |
| posts/{id}/submit-review | POST | post.create |
| posts/{id}/trash, posts/{id}/restore | POST | post.delete |
| posts/{id}/duplicate | POST | post.create |
| posts/{id}/autosave | GET, POST | post.edit |
| posts/{id}/lock | POST `{takeover}`, DELETE | post.edit |
| posts/{id}/revisions, posts/{id}/revisions/{no} | GET | post.read |
| posts/{id}/links, posts/{id}/duplicates, posts/{id}/seo-head | GET | post.read |
| posts/{id}/indexing | GET | post.read |
| posts/{id}/indexing/request, posts/{id}/indexing/inspect | POST | indexing.submit |
| posts/{id}/verify | GET, POST | post.read |
| posts/bulk | POST (two-step) | post.read + per action |
| posts/export | GET (CSV of the filtered list) | post.read |
| keyword-usage | GET `?keyword&exclude` → `{count}` | post.read |
| analysis/server-checks | POST (keyword reuse + duplicate title/description counts) | post.read |
| categories | GET, POST, PATCH, DELETE `?id=` | post.read / taxonomy.manage |
| tags | GET, POST (post.create, inline), PATCH, DELETE `?id=` | post.read / taxonomy.manage |
| authors | GET, POST, PATCH `?id=` | post.read / authors.manage |
| media | GET `?q&missing_alt&limit&offset` → `{items (with usedIn), total}`, POST multipart `file, alt_text?, title?, caption?` | post.read / media.upload |
| media/{id} | GET, PATCH (alt, title, caption, description, credit, license), DELETE | post.read / media.edit / media.delete |
| redirects | GET, POST, PATCH, DELETE `?id=` | redirects.edit |
| robots-txt | GET (content + versions), POST (validate + diff), PUT (save), PATCH (rollback) | seo.reports / robots.edit |
| robots-txt/test | POST `{path, userAgent, content}` | seo.reports |
| settings/seo | GET `{settings, history}`, PUT `{settings, confirm}` | settings.seo_global |
| settings/llms | GET, PUT | seo.reports / robots.edit |
| sitemaps | GET | seo.reports |
| sitemaps/submit | GET (refresh status), POST (submit) | seo.reports / indexing.submit |
| indexing/history | GET | seo.reports |
| indexing/retry | POST | indexing.submit |
| indexnow-key/{key} | GET (plain text key; reached via the rewrite) | public |
| integrations/gsc | GET (status), DELETE (disconnect) | seo.reports / gsc.connect |
| integrations/gsc/oauth/start, …/callback | GET | gsc.connect |
| integrations/gsc/properties | GET, PUT `{siteUrl}` | gsc.connect |
| integrations/indexnow | GET, PUT `{enabled}` | seo.reports / gsc.connect |
| links/report | GET `{orphans, broken, redirected}` | seo.reports |
| links/rebuild | POST | sitemaps.manage |
| 404s | GET | seo.reports |
| dashboard/seo | GET | seo.reports |
| audit-logs | GET `?action&limit` | audit.read |
| users | GET `{users, roles}`, PATCH `{id, role?, status?}` | users.manage |
| import/wordpress | GET (log), POST `{step: taxonomies \| posts \| finalize, offset, overwrite, runId}` | settings.permalinks (migration only, section 21) |

Status codes:
- **Success:** 200 / 201.
- **400:** invalid JSON.
- **401:** unauthenticated.
- **403:** forbidden or CSRF.
- **404:** not found.
- **409:** conflict (version, bulk token, settings confirmation, publish warnings).
- **413:** file too large.
- **415:** unsupported image.
- **422:** validation (plain message).
- **423:** locked by another editor.
- **429:** rate limit.

---

## 18. Default settings and seeds

`seo_settings` key `general` (validated by `normalizeSettings` / `validateSettings`):
```json
{
  "siteName": "{{SITE_NAME}}", "alternateName": "",
  "titleSeparator": "pipe", "titleTemplate": "%title% %sep% %sitename%", "descriptionTemplate": "",
  "organization": { "name": "{{SITE_NAME}}", "legalName": "", "logoUrl": "", "description": "", "sameAs": [], "phone": "", "email": "", "address": "" },
  "defaultSocialImage": "", "twitterSite": "", "requireFeaturedImage": true,
  "autoTocMinH2": 0, "trashRetentionDays": 30, "minWords": 300, "trustedDomains": [], "brandAliases": []
}
```
- **Separators:** hyphen `-`, pipe `|`, colon `:`, dot `·`, emdash `—`.
- **Caching:** settings are cached for 30 seconds; a broken stored value falls back to the defaults and never takes the blog down.
- **Pre-filling for a real site:** seed the organization from the site's existing constants (logo, social profiles, phone, email), plus `defaultSocialImage`, `twitterSite` and the brand aliases.
- **Other seeds:**
  - the roles, permissions and role permissions (3.4);
  - scoring config v1 (8.3);
  - the default robots.txt version (12.2);
  - `indexing` `{"indexnowEnabled": false}`;
  - `llms` `{"enabled": false, "content": "", "gscGenerativeSetting": "not_recorded", "recordedAt": null}`;
  - the `seo-media` storage bucket.

**Environment variables:**
- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL`, the publishable (anon) key, and the secret (service-role) key.
- **Jobs and encryption:** `CRON_SECRET`, `SEO_ENCRYPTION_KEY`.
- **Search Console:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- **Optional:** `NEXT_PUBLIC_SITE_NAME`.
- **Migration only:** `WORDPRESS_URL` / `WORDPRESS_API_URL`. Remove them after the migration.

**`next.config`:**
- Add the Supabase storage host to `images.remotePatterns` (`/storage/v1/object/public/**`) and to the CSP `img-src`.
- Add the IndexNow rewrite.
- After a migration, remove the old CMS host from both.

---

## 19. Non-functional requirements

- **Security:**
  - server-side permission checks everywhere, plus the same-origin rule (3.3);
  - parameterised queries only (the Supabase query builder or RPCs);
  - all HTML is sanitized; dangerous URL schemes are rejected;
  - an SSRF guard on the link checker;
  - third-party tokens are encrypted; secrets are redacted from the audit log; tokens are compared in constant time;
  - rate limits on indexing requests; RLS on every table, with no client grants.
- **Reliability:**
  - every side effect is best-effort and logged;
  - the proxy falls through on database errors;
  - scheduled publishing survives downtime (late jobs still publish and are audited);
  - a build never fails because the database is down: an empty listing at build time, and the last good page at runtime.
- **Performance:**
  - a single database client;
  - settings cached for 30 s, the redirect map for 60 s (stale-while-revalidate), robots.txt for 60 s in memory;
  - list pages show 20 rows; heavy recomputation only for stale rows; public pages are ISR (300 s) and tag-revalidated.
- **Accessibility:** WCAG 2.1 AA contrast; editor blocks and the media grid work from the keyboard; every input has a label; focus is visible.
- **UX copy:** short, plain sentences, no jargon in errors, WordPress/Rank Math wording for familiar elements.
- **Dates:** lists and revisions use `en-US` long dates ("November 21, 2026 @ 17:39:02"); the Publish box uses "Nov 21, 2026 at 17:39".
- **Tests:** `npm run test:seo` runs `node:test` suites through `tsx`.
  - **Required, at minimum (focus keywords):**
    - occurrence counting: case, word boundaries, hyphens, no overlaps;
    - density formula;
    - combined density, including the example 20 + 10 + 6 occurrences in 2,000 words = 1.8%, and no double counting of a short keyword inside a longer one;
    - adding, editing and removing keywords, and changing content, recalculate correctly;
    - stuffing is flagged;
    - duplicates and the 5-keyword cap;
    - the first-half title rule;
    - the featured image passes c3 and a2;
    - secondary keywords raise a3 and the score.
  - **Also cover:** the sanitizer (XSS), the block renderer (ids, FAQ, TOC), robots validation and the tester, schema validation, settings normalisation and validation, the permissions matrix, slug generation, redirect loop/chain detection and the bulk token flow.

---

## 20. Build order and acceptance checklist

**Build order:**
1. Database migration + seeds + storage bucket.
2. `db.ts`, audit, permissions, auth (single sign-on), the API wrapper and guard.
3. Design system CSS + `SeoAdminChrome` + login + `Gate` + `ui.tsx`.
4. Sanitizer and renderer + the posts service + the posts API.
5. Posts list: filters, row actions, bulk actions, export.
6. Post editor: classic, blocks, Rank Math box, snippet editor, sidebar boxes, revisions, autosave, locks, publish flow.
7. Scoring engines (with 8.0) + score storage and backfill.
8. Taxonomies, authors, media (frame + library).
9. Head/schema output + public blog + proxy redirects/410/404.
10. Sitemaps, robots, redirects screens.
11. Links graph, reports, suggestions.
12. Indexing, IndexNow, Search Console.
13. Settings, users, audit log, dashboard.
14. Cron jobs.
15. Tests.
16. *(If replacing WordPress)* the migration, section 21.

**Done when:**
- [ ] Every screen in section 7 exists with the described layout, wording, empty/loading/error states and WordPress look, including mobile drawer navigation and the media frame.
- [ ] The score shown in the editor, the Posts list and the dashboard is the same number for a saved post, and changes when focus keywords or the featured image change.
- [ ] Up to 5 focus keywords; density is combined; the title rule is first-half; there is no per-keyword density table in the UI.
- [ ] No alt-text error or warning anywhere (upload, editor, featured box, pre-publish).
- [ ] Publishing with blocking errors is impossible; warnings require acknowledgement.
- [ ] Changing a published slug creates a single-hop 301 and re-points older redirects. Trashed and 410-unpublished posts answer 410. Permanently deleted posts keep a 410 tombstone.
- [ ] Bulk actions and permanent deletes are two-step and audited; robots.txt dangers need CONFIRM; settings changes that alter template titles need confirmation.
- [ ] Two editors cannot overwrite each other silently (lock + version 409).
- [ ] The head has exactly one title, canonical and robots tag, plus one post JSON-LD graph, and it passes schema validation.
- [ ] No screen ever claims a page is indexed without a PASS inspection.
- [ ] Admin list tables stay inside the content area at every width (no `fixed` class collision).
- [ ] `next build` prerenders the current posts, even with a restored `.next/cache`.
- [ ] TypeScript and the production build are clean; there are no hydration warnings; `npm run test:seo` passes.
- [ ] *(Migration)* the zero-diff gate in 21.4 passed before WordPress was removed.

---

## 21. Migrating from a headless WordPress (Rank Math) without changing anything in search

Follow this exact order. On bshsolutions.net it moved 19 posts with **zero differences** in URL, title, description, canonical, robots, OG/Twitter, H1, dates, schema and breadcrumb.

### 21.1 Before importing: take a baseline
- Run the migration SQL first.
- Then, for every published WordPress post, fetch the **live public page** (the one the old headless frontend serves) with a Googlebot user agent and save the following to a JSON file:
  - status, `<title>`, meta description, canonical, robots;
  - og:title/description/type/image, twitter:title/card, `article:published_time`;
  - H1 text and the H1 count;
  - schema types, the article node (type, `@id`, headline, dates, author, keywords, articleSection, image) and the breadcrumb names.
- Use a normal browser user agent when listing posts from the WordPress REST API; some hosts reject Googlebot there.

### 21.2 The importer (`wp-import.ts` + `POST /api/v1/import/wordpress`, super admin)
**How it runs:**
- In **batches of 3 posts per request** (to stay under function time limits): `taxonomies` → `posts` (repeat with `nextOffset`) → `finalize`.
- It is idempotent through `wp_id`: already-imported posts are skipped unless `overwrite` is set.
- It writes a log to `seo_wp_migration_log` and keeps the raw post + Rank Math head in `seo_wp_post_source`.
- A temporary "Tools → Import from WordPress" screen (progress bar, results, log) drives it. It can equally be run once from a script as the super admin.

**Taxonomies:**
- Upsert categories (with parents) and tags by `wp_id` or slug.
- Create the shared author `{{EDITORIAL_AUTHOR}}` (slug `editorial-team`, job title "Editorial Team") once.

**For each post** (`/wp/v2/posts?_embed&status=publish`):
- **Conflicts first:**
  - if a non-trashed CMS post without `wp_id` already uses the slug, skip it and report it;
  - **delete any redirect whose source is `/blog/{slug}`** (a live post owns its URL), and log it.
- **Rank Math head:** fetch it from `/wp-json/rankmath/v1/getHead?url={permalink}` and parse title, description, OG, Twitter and the JSON-LD.
- **Featured image:** copy it into Storage (keep the WordPress alt; fall back to the title).
- **Content:**
  - map links that point at the old CMS host to the public domain (`/blog/{slug}` for post permalinks), turning other CMS pages into `/blog`;
  - drop `nofollow` from links that became internal; turn H1s into H2s;
  - turn YouTube/Vimeo iframes into links and strip `srcset`/`sizes`;
  - copy **every** `wp-content/uploads` image URL in the body (in `src` **and** `href`), preferring the full-size original over `-300x200` thumbnails, and replace every occurrence;
  - store the result as one classic `raw_html` block.
- **Post row:**
  - status published; `published_at` / `modified_at` from `date_gmt` / `modified_gmt`;
  - categories (primary = the first one that is not "uncategorized"), tags, the editorial author;
  - schema `BlogPosting`.
- **Title parity:** set `seo_title_raw` to the exact `<title>` the old frontend printed (on bshsolutions.net: the Rank Math title with the site suffix stripped, then shortened to about 65 characters by the old `getPostSeoTitle` rule). Leave it empty only when it equals the template output.
- **Description:** `meta_description_raw` = the Rank Math description.
- **Focus keywords:** Rank Math only exposes them in its schema `keywords` (comma-separated). The first becomes `focus_keyword` and the next four `additional_keywords`.
- **Social parity:** OG title/description and Twitter title/description = Rank Math's values (site suffix stripped). If any of them differs from the SEO title or description, set `use_seo_values = false` and store all four.
- A partial revision (`format: 1`, source `wordpress-import`).

**Finalize:** rebuild all links, score every imported post, revalidate the blog, and audit `wordpress.import`.

**While the import is pending**, the public blog may read WordPress through a fallback that maps WordPress posts onto the CMS shapes, and switch to the CMS once it has at least one published post. Remove the fallback afterwards.

### 21.3 Schema and page parity (the profile this build ships with)
The defaults in 11.1 and 11.2 already match a Rank Math headless frontend:
- `#richSnippet` article id, editorial Organization author, Home › Blog › Post breadcrumb;
- articleSection = all categories, alphabetical, joined with ", "; keywords joined with ",";
- one robots tag with the max-* directives;
- visible breadcrumb Home / Blog; the byline falls back to `{{EDITORIAL_AUTHOR}}`.

If the target site's baseline differs, change these defaults to match the baseline rather than "improving" them.

### 21.4 Zero-diff gate
- Build locally against the migrated database and take the same snapshot from the new site.
- Compare field by field (dates by instant, text with whitespace collapsed).
- **Every field must match** except image URLs, which now point at Supabase. Fix and re-run until the report says `fields that differ (posts): {}`.
- Also check that the database has **0** references to the old CMS host in `body_html` and that every post has its featured image.

### 21.5 Remove WordPress
- **Delete:** the WordPress client, the Rank Math head reader, the WordPress-only sanitizer, any WooCommerce client and route that is not used, the importer, its API route, the Tools menu item and the fallback.
- **Clean up:** remove the CMS host from `images.remotePatterns` and the CSP, the `WORDPRESS_*` / `WOOCOMMERCE_*` variables from `.env.example` and hosting, and update the comments.
- **Keep:** the `seo_wp_post_source` archive.
- Deploy, confirm the live site serves from the CMS, and only then shut the WordPress host down.

---

## 22. Known traps (each one already happened)

1. **Tailwind class collisions.** In a Tailwind project a bare class like `fixed` means `position: fixed`, not WordPress's `table-layout: fixed`. The Posts table then took the whole viewport width and the SEO Details column ran off the page. Never use bare utility names (`fixed`, `hidden`, `block`, `table`, `flex`, `grid`, `sticky`, `relative`, `absolute`, `container`, `contents`, `collapse`, `truncate`, …) as component classes; prefix them (`sa-fixed`).
2. **Stale build cache.** `unstable_cache` reused an expired entry from a restored `.next/cache` during `next build` and prerendered a deleted slug. Bypass the cache at build time and version the cache keys (11.4).
3. **`headers()` in ISR pages** makes the route dynamic, and can error at runtime. Log 404s from the post page with `after()` and the path only.
4. **A trashed test post holding a real URL.** A trashed CMS post with a WordPress slug made that URL answer 410 through the proxy map. The map ignores trashed posts whose slug is used by a live post, and the importer removes redirects sitting on imported URLs.
5. **Duplicate site-wide schema.** If the root layout already prints Organization and WebSite, don't print a second, shorter copy on posts (11.2).
6. **Robots meta split.** Putting the max-* directives only on a googlebot tag changed the visible robots meta; keep one robots tag (11.1).
7. **Range past the last row.** Supabase returns `PGRST103` for a page past the end; treat it as empty (404), not a server error.
8. **Regex escapes in generated code.** When code is generated by scripts, double-check `\s`, `\.`, `\b` and `\u…` in regexes and template strings. A `\b` turned into a backspace character and a `\s` into a literal `s` once.
