# SEO_MIGRATION_PLAN.md: Migration Republic WordPress → Next.js

> **Note (2026-11-24):** file paths in this report refer to the codebase layout *before* the Phase 1 `src/` restructure. See [docs/ARCHITECTURE.md §11](docs/ARCHITECTURE.md) for where each file moved.

**Audit date:** 2026-11-24
**Sources:** read-only queries against the live WordPress site at migrationrepublic.com.au (WP 7.1.5, Astra theme, Elementor Pro, Rank Math 1.0.282) through the connected WordPress/Rank Math API, plus this repository.
**Status:** This is a plan only. Nothing on the live site or in the code was changed.

> **Guiding rule:** every URL that returns 200 today returns 200 tomorrow, with the same path, the same trailing slash, the same title, meta description, canonical and robots directives, and equivalent structured data. Any exception needs explicit written approval.

---

## 1. Live-site inventory (measured, not estimated)

| Item | Live count | Brief's estimate | Note |
|---|---|---|---|
| Published posts | **117** (+6 drafts, 2 auto-drafts) | 150+ | Posts index is the page `/blog/` |
| Published pages | **414** (+2 in trash) | n/a | **All flat**: `parent = 0`, default template |
| Custom post types for occupations, visas, etc. | **None** | Assumed | Every content type is an ordinary WordPress page |
| Categories | 8 (`australia-work-visas` 98, `parent-visa` 16, `abroad-study` 11, `student-visa` 9, `protection-visa` 1, `visitor-visa` 1, `uncategorized` 1, `success-stories` **0**) | n/a | Category archives live at `/category/<slug>/` |
| Tags | 0 | n/a | |
| Media | 272 (241 webp, 17 svg, 11 png, 3 jpeg) | n/a | Attachment pages redirect to the homepage (Rank Math setting) |
| Rank Math redirections | **0** | n/a | Implicit WordPress old-slug redirects still need exporting (§3.5) |
| Sitemaps | `/sitemap_index.xml` → `post-sitemap.xml` (117), `page-sitemap1.xml`, `page-sitemap2.xml` (200 each), `page-sitemap3.xml` (13) | n/a | Category sitemap is off. HTML sitemap shortcode is enabled |
| robots.txt | `Disallow: /wp-admin/`, `Allow: /wp-admin/admin-ajax.php`, `Sitemap: …/sitemap_index.xml` | n/a | Generated virtually by Rank Math |
| Active Rank Math modules | sitemap, rich-snippet, local-seo, redirections, 404-monitor, link-counter, instant-indexing, **llms-txt**, analytics, content-ai, seo-analysis, ai-visibility | n/a | `/llms.txt` exists and should be preserved |

### 1.1 Permalink and URL facts

- **Posts:** `/%postname%/`, at the root with a trailing slash. Example: `https://migrationrepublic.com.au/partner-visa-processing-time-2026/`
- **Pages:** `/<slug>/`, at the root with a trailing slash (no nesting).
- **Posts and pages share one root namespace**, so the new router must resolve both from a single table.
- **Category archives:** `/category/<slug>/` (the category base is not stripped). Pagination is presumably `/category/<slug>/page/N/`; verify by crawl.
- **Blog index:** `/blog/`, with paginated `/blog/page/N/` (verify).
- **Date archives:** disabled. **Author archives:** enabled with `noindex`, yet the authors sitemap is enabled (a minor inconsistency).
- Search results are `noindex`. Empty taxonomies are `noindex`.
- Global robots: `index` with `max-snippet:-1, max-image-preview:large, max-video-preview:-1`. This must be reproduced.

### 1.2 Title and meta conventions (Rank Math)

- Title template for posts and pages: `%title% %sep% %sitename%`, with separator `-`. The WordPress site name is **"Migration and Visa Solutions - Registered Migration Agents"**, so rendered titles look like:
  `Subclass 189 Visa – Skilled Independent Visa Australia - Migration and Visa Solutions - Registered Migration Agents`
- Description template: `%excerpt%`, overridden per page by Rank Math fields where set.
- Default schema: posts use **BlogPosting**, pages use **Article**. The knowledge graph is an Organization named "Migration Republic", plus Local SEO.
- Canonicals are self-referencing, absolute, with a trailing slash. Example: `https://migrationrepublic.com.au/subclass-189-visa/`

**Decision embedded in this plan:** the CMS stores the **final rendered** title and description, captured from a crawl of the live HTML, as the preserved values for every migrated URL. Templates only apply to new content created after launch. This avoids subtle drift from re-deriving Rank Math variables.

---

## 2. Content classification (by slug pattern, needs your confirmation)

Because there are no post types, classification must be inferred. This heuristic count from the page list is accurate to within about ±5. The exact per-URL classification becomes a reviewed CSV in Phase 5.

| CMS type (target) | Slug patterns observed | Approx. live pages | Brief |
|---|---|---|---|
| Skill Occupation | `*-skills-assessment-*`, `*-skill-assessment-*`, `*-anzsco-*`, trades (`plasterer-…`, `roof-tiler-…`) | **~282** | 237 |
| Occupation list hubs | `/core-skills-occupation-list-csol/`, `/medium-and-long-term-strategic-skills-list-mltssl/`, `/short-term-skilled-occupation-list-stsol/`, `/regional-occupation-list-rol/`, `/skilled-occupation-list-australia/` | 5 | n/a |
| Visa Subclass | `subclass-NNN-*`, `visa-subclass-NNN-*`, `bridging-visa-*`, `parent-visa-subclass-*` | **~54** | 100 |
| Appeal & Review | `/appeal-review/` (hub), `aat-review`, `visa-refusal-appeal-australia`, `aat-fees`, `section-48`, `federal-circuit-court`, `visa-cancellations-australia`, `schedule-3-criteria`, `notice-of-intention-to-consider-cancellation`, `re-entry-ban-and-exclusion-period`, two PIC 4020 pages, `condition-8503` | **13** | 9 |
| Success Stories | `/successstories/` (hub) plus `*-story-*` / `*success-story*` pages | ~17 + hub | 50+ combined |
| Case Studies | `*-case-study-migration-republic/` | ~10 | (in the above) |
| Visa Solutions | `/visa-solutions/` (hub) plus `*-visa-solution/` | ~4 + hub | (in the above) |
| City Pages | `/migration-agent-{sydney,perth,melbourne}-2026/`, `/migration-agent-{gold-coast,canberra,brisbane,adelaide}/` | **7** | 6–7 |
| Article-like pages (unclear type) | `/visitor-visa-sc-600-vs-subclass-400/`, `/mistakes-that-risk-a-482-nomination/`, `/visitor-visa-refused-reapply/`, `/standard-482-vs-dama-pathway-2/`, `/australia-visitor-visa-with-no-travel-history/`, `/visa-for-conference-in-australia/`, `/parents-visitor-visa-no-income/` | 7 | n/a |
| Core / hardcoded pages | `/`, `/about/`, `/contact/`, `/blog/`, `/book-a-consultation/`, `/privacy-policy/`, `/terms-conditions/`, `/student-visa/`, `/visa-assistance/`, `/financial-consultancy/`, `/employer-sponsored-visas-australia/`, `/immigration-tools-and-calculators/`, `/homepage/` | ~13 | n/a |
| Blog posts | All 117 posts (several are visa or "consultant" landing pages in practice) | 117 | 150+ |

**Content-model implication:** the URL is **not** derived from the type. Each record stores its own exact `path`. Type only selects the template.

---

## 3. Anomalies found (preserve as-is unless you approve a change)

| # | Issue | URL(s) | Recommendation (needs approval) |
|---|---|---|---|
| 3.1 | Duplicate homepage, indexable, Rank Math score 19 | `/homepage/` vs `/` | Keep it 200 at migration (no change). Later, consider a 301 to `/` |
| 3.2 | `-2` duplicate slugs | `/subclass-888-visa-2/` (vs `/subclass-888-visa/`), `/standard-482-vs-dama-pathway-2/` | Keep. Review for consolidation post-launch |
| 3.3 | Malformed slugs | `/https-migrationrepublic-com-au-ahmeds-story-subclass-485-temporary-graduate-visa/`, `/metallurgist-skills-assessment-483-186-visa/` (typo "483") | **Keep exactly.** Never auto-"fix" slugs |
| 3.4 | **Slug collision:** a post (ID 3477) and a page (ID 3582) both use `subclass-403-visa-australia` | `/subclass-403-visa-australia/` | Crawl to see which one the live site serves. The other is unreachable today. Migrate only the served one at that path, and ask you about the other |
| 3.5 | Hardcoded links to slugs that do not exist | e.g. `…/visa-subclass-201-in-country-special-humanitarian-visa-australia/`, `…/partner-visa-subclass-309-100-australia/` in [lib/links.ts](lib/links.ts) | These probably resolve today through WordPress's automatic `_wp_old_slug` redirects. **Export all `_wp_old_slug` values** and recreate them as 301s |
| 3.6 | Near-duplicate post vs page | post `/australia-visitor-visa-with-no-travel/` vs page `/australia-visitor-visa-with-no-travel-history/` | Keep both. Flag for later cannibalisation review |
| 3.7 | Empty category | `/category/success-stories/` (0 posts, noindex via empty-taxonomy rule) | Preserve the same behaviour |
| 3.8 | Very long titles caused by the site name | All pages | Preserve verbatim at launch. Any shortening is a separate, approved SEO change |

---

## 4. Target URL architecture in Next.js

1. **`trailingSlash: true`** in `next.config.ts`. Non-negotiable. Without it, Next.js 308-redirects every `/slug/` to `/slug`, which changes every canonical URL on the site.
2. **One route table** (`seo.routes`: `path` UNIQUE → `content_id`, `type`, `status`), which is the single source of truth for public URLs. Paths are stored normalised with leading and trailing slashes.
3. **One root resolver:** `app/(website)/[...slug]/page.tsx` looks up the path, then renders the template for that type. Hardcoded pages (`/`, `/about/`, `/contact/`) are explicit routes and take precedence. Static routes such as `/tools/*` and the booking pages keep their own folders.
4. **Category archives:** `app/(website)/category/[slug]/[[...page]]`. **Blog index:** `/blog/` plus `/blog/page/N/`.
5. **Rendering:** SSG at build time for all published routes (`generateStaticParams` from the route table), with ISR as a safety net. CMS publish, unpublish and slug changes trigger on-demand `revalidatePath` for the URL, its archives, and the sitemaps. All metadata goes through `generateMetadata`, so it is present in the initial HTML.
6. **Status codes:**
   - Published → 200.
   - Unknown → real 404, from `notFound()`, not a soft 404.
   - Deliberately removed → 410 (needs approval).
   - Redirects → 301 from the `redirects` table, applied in the proxy/middleware before rendering.
   - Drafts and scheduled content → 404 to the public; previewable only with an auth-checked preview token.
7. **Noindex safety:** robots meta defaults to `index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1`. `noindex` must be set per record by a user with the SEO permission, and every change is audit-logged. Non-production deployments send `X-Robots-Tag: noindex` **at the edge only, keyed on environment**, never stored in content. An automated test fails the build if any production route carries `noindex` without it being set in the database.
8. **Media URLs:** keep `/wp-content/uploads/YYYY/MM/<file>` working. Import files into a public Supabase Storage bucket under the same relative paths, and add a Next.js rewrite from `/wp-content/uploads/:path*` to the storage URL. Content HTML then needs no rewriting and image URLs are preserved.
9. **Legacy WordPress endpoints:**
   - `/feed/` and `/category/x/feed/`: serve an RSS feed or 301 to `/blog/` (decision needed).
   - `/wp-admin/` and `/wp-login.php`: 404.
   - `?p=<id>` shortlinks: 301 using the stored WordPress ID.
   - Attachment pages: 301 to `/` (current behaviour).
   - `/author/<name>/`: keep noindex, or 301 to `/about/` (decision needed).
   - `/llms.txt`: regenerate from the CMS.

---

## 5. immigrationagentnearme.com, an SEO decision needed

This codebase currently serves immigrationagentnearme.com with its own indexed URLs: `/`, `/sydney` (and 6 other cities), `/blog`, `/blog/<slug>`, `/tools/*`, `/visas`, `/pricing`. All of them use canonicals on immigrationagentnearme.com, **without trailing slashes**.

There are three options:
- **A. 301 everything to Migration Republic equivalents** (e.g. `/sydney` → `https://migrationrepublic.com.au/migration-agent-sydney-2026/`, `/tools/pr-calculator` → `https://migrationrepublic.com.au/tools/pr-calculator/`). This consolidates equity. **Recommended.**
- B. Keep it as a separate lead-generation site. That needs multi-domain support in the app, which adds scope.
- C. Retire the domain without redirects. Not recommended.

The tools are new to migrationrepublic.com.au. They will live at `/tools/<tool>/` there, and must not collide with existing MR posts such as `/australia-pr-points-calculator/` and `/visa-sponsorship-cost-estimator/`, which stay untouched.

---

## 6. Data to capture before migration (baseline)

| Capture | Method | Stored in |
|---|---|---|
| Full URL list: posts, pages, categories, pagination, sitemaps, robots, llms.txt | WordPress REST API + sitemap parse | `migration_url_inventory` + CSV in `scripts/migration-reports/` |
| Per-URL rendered SEO: status, final URL, `<title>`, meta description, canonical, robots meta, OG and Twitter tags, H1, JSON-LD blocks, hreflang | Headless crawl of the live HTML (respecting WP Rocket caching) | Same table (JSON snapshot) |
| Rank Math saved fields: title, description, focus keyword, robots, canonical override, schema per post | Rank Math API (`get_post_seo_meta`, `get_post_schema`) | Same |
| Internal links per page, plus inbound link counts | Crawl + Rank Math link-counter | `migration_link_graph` |
| Images: URL, alt text, dimensions; featured images | REST `media` + crawl | Media import manifest |
| `_wp_old_slug` and other implicit redirects | Post-meta export (REST or WP-CLI) | `redirects` (pending review) |
| Rank Math 404 log | Rank Math API | Reference list for new redirects |
| Google Search Console: top pages, queries, indexed count; backlinks | **Needs your access/export** | Prioritisation list |
| Elementor source per page | REST `content.rendered` (canonical) plus `_elementor_data` (structure) | Raw archive (kept permanently) |

---

## 7. Content conversion approach (Elementor)

- **Stage 1 (launch):** import the **rendered HTML** of each page or post into a sanitised "legacy HTML" block. Strip Elementor wrapper markup and inline scripts while keeping semantic structure (headings, lists, tables, links, images). Pages render pixel-different but SEO-equivalent: the same text, headings, links and images.
- **Stage 2 (post-launch, page by page):** convert legacy blocks into structured CMS blocks (FAQ, tables, CTA, etc.) inside the editor. Every conversion creates a revision.
- **Special widgets:** TablePress tables, Essential Addons elements, Elementor forms, timelines and Trustindex Google reviews need mapping rules. Forms are replaced by native Next.js forms that feed CRM leads.
- **Sanitisation:** HTML is sanitised with an allow-list on import **and** on render. This closes the XSS issue in PROJECT_AUDIT M-2.

---

## 8. Sitemaps and robots (new platform)

- Serve **`/sitemap_index.xml`** at the same URL, because it is already submitted to Search Console, with child sitemaps per type (`/post-sitemap.xml`, `/page-sitemap1.xml`, … or new per-type names). `lastmod` uses the real content `updated_at`, never build time.
- Only `index` + published + canonical-to-self URLs are included. Automated tests check the sitemap and noindex for consistency.
- `robots.txt` is equivalent to today's, with Next.js paths such as `/admin/`, `/seo-admin/`, `/api/` and `/sign/` disallowed. These protected areas also send `noindex` headers; disallow alone does not deindex.

---

## 9. Validation and tooling (Phase 4/5 deliverables, in `scripts/` and `tests/seo/`)

| Tool | What it checks | Pass criterion |
|---|---|---|
| `url-audit` | Every baseline URL against staging | 100% of baseline 200-URLs return 200 at the identical path (or an approved 301) |
| `seo-validation` | title, meta description, canonical, robots, H1, OG | Exact match to baseline, unless an approved change exists |
| Schema diff | JSON-LD `@type` set per URL; structured-data validation | No lost types; zero errors |
| Link check | All internal links and images on staging | 0 internal 404s; 0 redirect chains longer than 1 hop |
| Sitemap check | Sitemap vs route table vs robots | 1:1 consistency |
| Render check | Initial HTML (no JavaScript) contains the content, title and meta | 100% |
| Performance | Lighthouse/CWV on a sample per template | ≥ WP Rocket baseline on LCP/CLS |

A migration report (CSV + HTML) is produced per run in `scripts/migration-reports/`.

---

## 10. Cut-over plan (requires explicit approval at each gate)

1. **Staging:** run on a protected subdomain (password plus `X-Robots-Tag: noindex`), loaded with the full imported content.
2. **Content freeze** on WordPress, then a final delta export and re-validation (§9).
3. **Go/no-go review** with the validation report. You approve.
4. **DNS/domain switch.** Not performed by me without your explicit instruction.
5. **Post-launch, for 72 hours:** live re-crawl, Search Console sitemap resubmission, 404 monitoring, top-page spot checks.
6. **Rollback:** keep WordPress intact and read-only for at least 60 days. Rollback means pointing DNS back.
7. **Monitoring for 30 days:** indexed pages, impressions, clicks and rankings for the top 100 pages compared with the baseline.

---

## 11. SEO-specific risks

| Risk | Mitigation |
|---|---|
| Trailing-slash or case drift | `trailingSlash: true`, normalised paths, automated diff |
| Rank Math per-page overrides lost | Rendered-HTML crawl is the source of truth |
| Schema types lost (Article, BlogPosting, Organization, LocalBusiness, FAQ) | Per-URL JSON-LD diff |
| Accidental noindex on production | Environment-keyed header plus a build-failing test |
| Image URLs change | `/wp-content/uploads` rewrite plus a 200 check on every image |
| Layout or content changes affecting rankings | Stage 1 keeps the text and headings identical |
| Large-site build times | ISR plus on-demand revalidation; SSG of the top pages by traffic |
