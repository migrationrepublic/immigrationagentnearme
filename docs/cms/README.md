# SEO Admin CMS — implementation notes

**Spec:** [seo-admin-build-prompt.md](../../seo-admin-build-prompt.md) (Revision 2). The spec is followed as written; this file records the **only** places it is adapted to Migration Republic, and why.
**Related:** [docs/ARCHITECTURE.md](../ARCHITECTURE.md) · [SEO_MIGRATION_PLAN.md](../../SEO_MIGRATION_PLAN.md)

---

## 1. Spec adaptations

Each adaptation follows a rule the spec itself sets: §21.3 *"If the target site's baseline differs, change these defaults to match the baseline rather than 'improving' them"*, and principle 9, *"Migrations change nothing in search."*

| # | Spec says | This build does | Why |
|---|---|---|---|
| A1 | Posts live at `/blog/{slug}`, no trailing slash; canonical without slash | Every post and page at **`/{slug}/`** with a trailing slash. Archives at `/category/{slug}/` and `/author/{slug}/`. All defined once in [`src/config/site.ts`](../../src/config/site.ts) | The live WordPress site uses `/%postname%/` for 117 posts and 414 pages. Changing it would change every URL. |
| A2 | Blog posts only | **Post types** (`seo_post_types` + `seo_posts.post_type`): post, page, occupation, visa_subclass, appeal_review, success_story, visa_solution, city_page. One editor and one SEO toolset for all of them. New types are a database row | The site has ~414 pages of several kinds. This is how WordPress itself works (`wp_posts.post_type`). |
| A3 | Slugs unique among non-trashed posts | Unique among non-trashed posts **of every type** | Posts and pages share one root URL namespace. This also prevents a repeat of the live `/subclass-403-visa-australia/` post/page collision. |
| A4 | Reserved slugs: feed, page, author, category, tag, admin | Plus this app's root routes (`tools`, `blog`, `seo-admin`, `api`, `sign`, `about`, `contact`, …) and WordPress system paths | A post at the root must not shadow an application page. |
| A5 | — | `seo_media.legacy_url` | Keeps each original `/wp-content/uploads/…` URL so image URLs can stay identical (SEO plan). |
| A6 | — | `seo_posts.parent_id`, `menu_order` | WordPress page hierarchy, kept for future nested pages. |
| A7 | Default separator `pipe`, template `%title% %sep% %sitename%` | Seeded with `hyphen` and `%title% %sep% Migration and Visa Solutions - Registered Migration Agents`; site name "Migration Republic" | Reproduces the live Rank Math `<title>` format exactly for new posts. |
| A8 | Seed the site's existing robots rules verbatim | Live Rank Math rules (`/wp-admin/` lines) + `/admin/ /seo-admin/ /api/ /preview/ /sign/` + `Sitemap: …/sitemap_index.xml` | Same as the spec; these are this site's rules. |
| A9 | Host role `admin` → super_admin, `manager` → editor | Host role is read from this app's CRM `admins` table | That is this site's existing admin login. |
| A10 | Files in `lib/seo-system/`, no `src/` | `src/modules/cms/core/` (browser-safe), `src/modules/cms/services/` (server-only), routes in `src/app/api/v1/` | The agreed project architecture. Boundaries are enforced by ESLint and `server-only`. |
| A11 | Tests with `node:test` (`npm run test:seo`) | Vitest (`pnpm test`); the migration runs against real Postgres (PGlite) | The project's test runner, plus real SQL verification without touching any live database. |

Everything else — tables, columns, permission matrix, messages, status codes, behaviours — follows the spec exactly.

## 2. File map (spec name → this project)

| Spec (`lib/seo-system/…`) | Here |
|---|---|
| permissions | `src/modules/cms/core/permissions.ts` |
| settings-defaults (+ normalize/validate) | `src/modules/cms/core/settings.ts` |
| site-config | `src/config/site.ts` |
| slug helpers | `src/modules/cms/core/slug.ts` |
| db (`db()`, `must()`) | `src/modules/cms/services/db.ts` |
| SeoError | `src/modules/cms/services/errors.ts` |
| auth (`getSeoAuth`) | `src/modules/cms/services/auth.ts` |
| api (`handler`, guard) | `src/modules/cms/services/api.ts` |
| audit | `src/modules/cms/services/audit.ts` |
| crypto | `src/modules/cms/services/crypto.ts` |
| settings (store) | `src/modules/cms/services/settings.ts` |
| users | `src/modules/cms/services/users.ts` |
| audit log reader | `src/modules/cms/services/audit-log.ts` |
| migration | `supabase/migrations/20261128000000_seo_cms.sql` |
| text, sanitizer, blocks, keywords, checklist, score, analysis, schema, head, robots rules, redirect rules, payload, post-view | `src/modules/cms/core/*.ts` (browser-safe; the editor and the server share them) |
| posts lifecycle, post-data, post-list, bulk, taxonomy, authors, media, redirects, links, scoring-store, seo-head, sitemaps, robots-store, indexing, gsc, verify, effects, jobs, dashboard, editor-data, page-auth | `src/modules/cms/services/*.ts` (server-only) |
| REST API (§17) | `src/app/api/v1/**/route.ts` (every route via `handler(permission, fn)`), cron at `src/app/api/cron/seo-scheduler` |
| proxy (§3.2) | `src/proxy.ts`: matches **only** `/seo-admin` and `/preview` |
| admin screens (§6–7) | `src/app/seo-admin/` (`layout.tsx` = styles + noindex; `(panel)/layout.tsx` = gate + chrome + `after(tickScheduler)`), `src/app/preview/[id]` |
| components (§5, §7) | `src/components/seo-admin/` (`api-client`, `ui`, `SeoAdminChrome`, `BulkToolbar`, `PostRowActions`, `MediaLibrary`, `IndexingPanel`, `paste-clean`, `TaxonomyScreen`, `AuthorsScreen`, `editor/*`, `seo/*`) |
| styles | `src/app/seo-admin/seo-admin.css`, scoped under `.sa-root` (no bare Tailwind class names) |

## 3. Build plan and status

| Chunk | Spec sections | Status |
|---|---|---|
| **B1 Foundation:** migration + seeds + bucket; db, errors, audit, crypto, permissions, SSO auth, API guard; settings, users, audit-log | §2–4, §16, §18 | **Done** |
| **B2 Content core:** sanitizer, block renderer, posts lifecycle, revisions, autosave, edit locks, pre-publish checks; taxonomies, authors, media | §9, §10, §7.5–7.7 | **Done** |
| **B3 Scoring:** focus keywords, checklist, 100-mark score, GEO/AEO analysis, storage + backfill | §8 | **Done** |
| **B4 SEO output engines:** head tags, schema graph + validation, redirects (single hop), tombstones/410, 404 log, robots validator/tester, sitemaps, links graph, reports, bulk, export | §11–13 | **Done** (engines + admin; public wiring deferred, see below) |
| **B5 Indexing & jobs:** IndexNow, Search Console OAuth + inspection, live verification, outbox + cron, dashboard, llms settings | §14, §15, §7.2 | **Done** |
| **UI:** every screen in §6–7 (dashboard, posts list + bulk, classic + block editor, Rank Math box, snippet editor, sidebar boxes, revisions, media frame/library, taxonomies, authors, reports, redirects, robots, indexing, integrations, settings, users, audit log), login, preview | §5–7 | **Done** (2026-11-28) |
| Public wiring on the live domain | §11.4, §12 | **Post rendering done 2026-12-07** (see below); robots/sitemaps/redirects/410/404 still deferred |
| Migration from WordPress | §21 (+ SEO_MIGRATION_PLAN.md) | After the CMS works end-to-end on staging |

**Deliberately NOT wired yet (protects the live site's SEO):** the public `robots.txt`, `sitemap_index.xml` / `post-sitemap.xml` / `page-sitemapN.xml`, proxy redirects/410s/404 logging and public post rendering at `/{slug}/`. The engines exist and are tested (`routePublicPath`, `buildSitemapSet`, `renderSeoHead`, `getActiveRobots`). They get switched on in the public-site phase, after the WordPress import passes the zero-diff gate (§21.4). Until then the existing `src/app/robots.ts` and `sitemap.ts` stay as they are. The only public-facing addition is the IndexNow key rewrite in `next.config.ts`, which matches exactly `/{32 hex chars}.txt`.

**Public post rendering (2026-12-07).** Published CMS content is served at its WordPress URL `/{slug}/`:
- **Route:** `src/app/(website)/[city]/page.tsx` serves the hard-coded city pages first, then the CMS (`services/public-posts.ts` → `getPublicPost`, cached under `CONTENT_TAG`; refreshed on every save). The body is `CmsPublicPost` / `CmsPostBody`, which `/preview/{id}` also uses.
- **Hard-coded pages stay hard-coded** (owner's decision): `/`, `/about/`, `/contact/` and Book Consultation. WordPress's `/book-a-consultation/` 301-redirects to `/book-consultation` (`core/public-paths.ts`).
- **Trailing slash:** `skipTrailingSlashRedirect: true` in `next.config.ts`. `src/proxy.ts` 308-redirects `/{slug}` → `/{slug}/` only for slugs that are not `RESERVED_SLUGS`, so app routes, the API and the Stripe webhook keep their URLs.
- **Blog:** `/blog/` lists the CMS posts (WordPress's title and H1). The old `/blog/{slug}` URLs 308-redirect to `/{slug}/`. The site no longer calls the WordPress API.
- **Check:** `scripts/cms/verify-public-site.mts --base=http://localhost:3100` (after `next build` + `next start`). Result 2026-12-07: **532/532 WordPress URLs identical** (status, slash redirect, title, description, robots, canonical path, OG/Twitter, schema keywords, H1).

**Verification (2026-11-28):** `tsc` clean · 352/352 tests (engines, routes refuse anonymous callers, proxy scope, migration on real Postgres via PGlite) · lint clean for all CMS/admin files (project total 17 errors / 10 warnings, all pre-existing, down from 19 / 31) · `next build` passes from `C:\` with every public page still static.

## 4. Applying the migrations

Apply in order, **staging first**, production only with approval. All are idempotent and never delete content.

| File | What it does |
|---|---|
| `20261128000000_seo_cms.sql` | All `seo_*` tables, functions, seeds and the `seo-media` bucket. Does not touch existing tables. |
| `20261129000000_seo_post_types_trim.sql` | Removes the **Pages** and **City Pages** content types (Home, About, Contact, Tools and city pages are hard-coded Next.js pages). A type is removed only if no post uses it. |

After the first migration, sign in to SEO Admin with an existing admin account; it is created automatically as Super Admin.

## 4a. Template designs (Visa Subclass, Occupation, Visa Solution, Success Story)

**No template picker:** the content type decides the design (`src/modules/cms/core/templates.ts`).

| Design | Source HTML | Content types |
|---|---|---|
| `pv` | `subclass.html` (also covers `occupation.html`) | Visa Subclasses, Skill Occupations, Appeal & Review |
| `story` | `visasolution.html` (also covers `successstorie.html`) | Visa Solutions, Success Stories |

Blog posts keep the standard article layout.

**How a page is added (≈2 minutes):** Add New → the type → **📋 Paste HTML** → paste the page HTML (CSS and schema scripts may be included; they are removed) → Convert → review → Publish.

The converter (`src/components/seo-admin/design-import.ts`) turns the HTML into blocks:

| Pasted HTML | Becomes |
|---|---|
| the section with the `<h1>` | **hero** block. The template renders it, and the H1 text is copied into Custom H1 so the keyword checks see it. |
| the FAQ section | **FAQ** block, rendered in the design's markup. The CMS generates FAQPage schema from it. |
| every other section | **design section** block, edited in place (Visual) or as HTML |
| `<style>`, JSON-LD scripts, contact bar, page header | removed: the stylesheet, the schema and the contact bar are built into the template |

Each page can have any number of sections, in any order, with long or short text.

**Styles:**
- `src/components/website/cms-templates/pv.css` and `story.css` are **generated** by `python scripts/cms/scope-design-css.py`. It extracts the `<style>` from the design file and scopes every rule under `.tpl-pv` / `.tpl-story`, so it can never affect other pages.
- Hand-written additions go in `pv-extra.css` / `story-extra.css`.
- Fonts come from `next/font`. Font Awesome (story design only) is loaded from cdnjs.

**Safety:**
- Design sections use the sanitizer's **design mode**. It keeps SVG icons, `<i>` icons and inline styles from an allowlist of CSS properties.
- It removes scripts, event handlers, `url()`/`expression` values and iframes.
- Blog content keeps the strict rules.
- Stored HTML is sanitized again before it is shown in the editor.

**SEO:**
- Exactly one H1 per page: the hero's, or the title if there is no hero. Extra H1s become H2.
- The body sent to the scoring engine has no H1, so "Exactly one H1" passes.
- The heading checks, TOC, links report and keyword checks all read the design sections.

**Rendering:** `DesignedPost` (`src/components/website/cms-templates/DesignedPost.tsx`) is used by `/preview/{id}` now, and by the public routes when they are wired (deferred, see §3).

### Template performance, accessibility and AI visibility (keep these rules)

**Speed** (target LCP under 1 s on a cached page):
- **No client JavaScript.** `DesignedPost` is a server component that outputs static HTML.
- **No icon font, no third-party CSS.** Font Awesome `<i class="fa-…">` becomes inline SVG (`core/template-optimize.ts`, icons generated by `scripts/cms/build-template-icons.mjs` from Lucide, ISC licence).
- **Fonts:**
  - Inter is the site's own variable font (`--font-sans`, root layout), never loaded twice. The pv design needs nothing else.
  - The story design adds Poppins 500–800 (preloaded: it is the H1 font), Montserrat 700–900 and Open Sans 400 (both not preloaded).
- **Images:**
  - the first hero image gets `fetchpriority="high"` and is never lazy;
  - every other image is `loading="lazy" decoding="async"`;
  - `width`/`height` come from the media library (no layout shift);
  - `srcset` uses the stored 640/1080/1600 px WebP copies.
- **Off-screen sections** use `content-visibility: auto`.
- **Hero, byline and sections** are emitted as one sibling stream: the design CSS relies on `:last-of-type` and other sibling selectors.

**Accessibility:**
- every `<img>` has `alt`;
- decorative SVGs are `aria-hidden`;
- FAQ questions are real `<h3>` headings;
- visible keyboard focus;
- `prefers-reduced-motion` is respected;
- the page is an `<article>` landmark.

**Crawlers and answer engines:**
- one H1 per page;
- server-rendered content;
- the FAQ question/answer pairs are marked up as both headings and FAQPage schema;
- the Article schema adds `abstract` (Answer summary) and `citation` (References) when the editor fills them;
- a visible "Updated … · By …" line appears when "Show the Updated date" is on;
- robots allow full snippets and large image previews (`max-snippet:-1`, `max-image-preview:large`).

## 4b. Media uploads (automatic optimization)

Every upload goes through `optimizeImage()` (`src/modules/cms/services/media.ts`, using `sharp`):
- auto-rotates the image from its EXIF orientation;
- **removes all metadata** (EXIF, GPS, camera data) for privacy and smaller files;
- shrinks the longest edge to 2560 px if it is larger;
- converts to **WebP** at quality 82. The original format is re-encoded only when WebP saves less than 10 %, and the smaller result is kept.

Exceptions:
- **GIFs** are stored as they are, because they may be animated.
- **AVIF** is re-encoded only when it has to shrink.
- Files that only look like images are rejected.

Filenames become lowercase-hyphenated and are stored under `YYYY/MM/`.

**Vercel request limit:** Vercel rejects request bodies over 4.5 MB, so the browser scales larger photos down to 2560 px before sending them. The server then optimizes them as usual.

**Media in use cannot be deleted.** Usage is recorded from the featured image, image and gallery blocks, and every `<img>` in the rendered page (design sections, hero, classic content), matched by URL.

## 5. Environment variables (all optional until their feature is used)

| Variable | Used for |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public origin. Default `https://immigrationagentnearme.com` (the current domain). Switching to `https://migrationrepublic.com.au` is the last step of the project: set this variable, then edit the `Sitemap:` line in SEO Admin → Robots.txt. |
| `SEO_ENCRYPTION_KEY` (16+ chars) | Encrypting Search Console tokens; salt for audit IP hashes; signing bulk-action tokens |
| `CRON_SECRET` (16+ chars) | `/api/cron/seo-scheduler` (call it every 5–15 minutes from Vercel Cron with `Authorization: Bearer …`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Search Console OAuth (redirect URI `{origin}/api/v1/integrations/gsc/oauth/callback`) |
