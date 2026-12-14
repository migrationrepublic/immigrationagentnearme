# WordPress → CMS migration (Migration Republic)

Everything here is evidence for the zero-diff gate (spec §21.4): what Google saw on the
live WordPress site, what was imported, and how the CMS output compares.

## Blog posts

| Step | Command | Writes to the database? |
|---|---|---|
| 1. Baseline + pre-flight (dry run) | `pnpm cms:import-blog` | No. Only writes `blog-baseline.json` |
| 2. Import | `pnpm cms:import-blog --apply` | Yes. Safe to re-run: posts already imported (matched by WordPress id) are skipped |
| 3. Match check | `pnpm cms:verify-blog` | No. Writes `blog-diff.json` |

**Sources:**
- Content, exact dates, categories and the featured image come from the public WordPress REST API (no login needed).
- Title, description, robots, canonical, OG/Twitter, focus keywords and the article section come from the **live page `<head>`**: exactly what Google sees.

**What is kept exactly:**
- the URL path (`legacy_path`);
- the body HTML, including the `/wp-content/uploads/…` image URLs;
- the publish/modified dates;
- titles and descriptions: stored only when they differ from the CMS template, so the output is identical either way;
- robots and canonical;
- focus keywords (the first one is the primary);
- categories (the primary = Rank Math's `article:section`).

Images are stored **unchanged** in the media library at the same path (`wp-content/uploads/YYYY/MM/file`), with `legacy_url` set. Responsive copies are added.

**Intended differences:**
- **Author.** The live schema names the WordPress login e-mail as the author. The CMS uses the editorial byline instead, and the old `/author/…/` archive URL is 301-redirected to `/author/editorial-team/`.
- **og:image host.** It points to the media library until cut-over, when `/wp-content/uploads/*` is served from storage.

**Nothing is sent to search engines** during an import: no sitemap pings and no IndexNow. The links are only indexed and the SEO scores calculated.

Files:
- `blog-baseline.json`: the live snapshot;
- `blog-import-report.json`: imported, skipped and failed posts;
- `blog-diff.json`: the match-check result.

## Blog import result (2026-12-04, final 2026-12-05)

- **123/123 imported, 0 skipped, 0 failed; 128 images.**
- **Match check (`pnpm cms:verify-blog`):** title, description, canonical, robots, OG and Twitter, focus keywords, schema type, URL, status, and publish and modified dates are **identical for all 123 posts**.
- **Focus keywords:** 7 posts have 6–7 keywords on the live site (Rank Math PRO). After migration `20261205000000` was applied, they were re-synced with `--resync-keywords` (2026-12-05).
- **`/subclass-403-visa-australia/`:** WordPress had both blog post 3477 and Elementor page 3582 on this URL. **Owner's decision (2026-12-05): the blog post owns the URL**, and the Elementor page is not imported. The live H1 came from the Elementor page, so the CMS shows the post's own H1. The verifier reports this as an intended difference.
- **Intended differences:** the og:image path (served from the CMS media library until `/wp-content/uploads/` is mapped at cut-over) and the author (the live schema exposes the WordPress login e-mail; the CMS uses the editorial byline).

## Pages (exact mode), 2026-12-04

| Step | Command |
|---|---|
| Baseline (live pages as Google sees them) | `pnpm cms:baseline-pages` |
| Dry run plus in-memory content check for one group | `pnpm cms:import-pages --group=<occupation\|subclass\|story\|appeal\|rest\|all> --check` |
| Import a group (safe to re-run; failures roll themselves back) | `pnpm cms:import-pages --group=<…> --apply` |
| Match check | `pnpm cms:verify-pages [--type=occupation]` |

**Exact mode.** Each page is taken from the **live rendered page**, after the WordPress snippets ran (for example the dynamic H1):
- HTML-widget content is kept verbatim: hero with the live H1, then sections in the original order;
- the page's **own CSS** is kept, scoped to the page;
- its **in-page schema** (FAQPage, Service, BreadcrumbList, Article) is kept;
- WP Rocket lazy-loading is undone.

Pages built with Elementor widgets keep their Elementor markup plus Elementor's page and kit CSS. Blank pages keep only their title H1.

**Result (final, 2026-12-05):** **412 pages imported**, 0 failed. 15 of 17 checks are identical on all 412: URL, status, dates, title, description, canonical, robots, OG/Twitter, focus keywords, headings, links, and images with alt.
- **Body text** is identical except on 6 pages (`/`, `/about/`, `/contact/`, `/book-a-consultation/`, `/successstories/`, `/core-skills-occupation-list-csol/`). On these, WordPress-only form labels, Stripe "Book Consultation" buttons and a popup "×" were deliberately not copied. Those forms cannot work without WordPress; use the site's own contact and booking forms instead.
- **Schema:** identical on all pages except `/book-a-consultation/`. The live page has no ImageObject; `pnpm cms:import-pages --sync-schema-image` fixes this once the `schema_image` column exists (see below).
- The home page has no BreadcrumbList, as on the live site (the CMS rule changed 2026-12-05).

**Not imported (intended):**
- `/blog/`: WordPress's automatic post list; the CMS blog list replaces it.
- ~~`/subclass-403-visa-australia/` (Elementor page 3582)~~: imported 2026-12-07 (see the Rank Math section).

**Schema image:** the `schema_image` column was applied 2026-12-06, and `--sync-schema-image` was run. Schema types are now identical on all 412 pages.

**Focus keywords (checked against Rank Math itself, 2026-12-06):**
- The 43 pages without a focus keyword in Rank Math are exactly the 43 without one in the CMS.
- Keywords with `&` were stored as `&amp;` (Rank Math prints them escaped in the schema). There were 3: `/airconditioning-mechanical-services/`, `/information-organisation-professionals-nec-skills-assessment-482-186-visa/`, and blog post `/palm-scheme-australia-2026-complete-guide/`. They are fixed: the importer now decodes entities.
- `pnpm cms:import-blog --resync-keywords` now re-syncs blog posts **and** pages from the baselines.
- The full lists were checked against Rank Math's stored meta on 9 pages, and the primary keywords on 20 more, including `–`, `/`, `?`, `:`, brackets and lowercase. All are identical.

## Rank Math settings, stored exactly as in WordPress (2026-12-06)

**Why.** The first imports stored what the live page *prints* in the CMS's raw fields. For example, 418 automatic descriptions were saved as fixed text. The output was identical, but the editor's Rank Math box did not match WordPress.

**Source of truth.** The WordPress database dump (`migrationrepublic_6tables_2026-12-06.sql`) and the WXR export agree on every Rank Math field for all 537 live items:
- `python -I -X utf8 scripts/cms/wp-source-db.py` → `reference/db-source.json` (posts, Rank Math meta and safe options only; never the Google OAuth tokens) plus `reference/db-source-content.json`;
- `python -I -X utf8 scripts/cms/wp-source-wxr.py` → `reference/wxr-source.json`.

All reference files are git-ignored.

**Rank Math rules ported** (`src/modules/cms/core/rank-math.ts`, plugin 1.0.283):
- **Automatic description:** the first paragraph that contains the primary keyword, else the first paragraph, cut to 160 characters at a word.
- **Saved descriptions:** cleaned as Rank Math prints them.

`scripts/cms/check-rank-math-descriptions.mts` proves the port: 536/537 are identical to the live site. The one left is the 403 URL below.

**Snapshot (`seo_post_seo.rank_math`, migration `20261206000000`).** It holds the saved `rank_math_seo_score` plus the automatic description WordPress prints. The CMS shows these while the post is unchanged. After an edit it calculates its own values: the score after any SEO or content change, the description after a content or primary-keyword change.

| Step | Command | Writes? |
|---|---|---|
| Apply migration `supabase/migrations/20261206000000_seo_rank_math_snapshot.sql` in Supabase | — | schema only |
| Dry run: shows every change, writes `rank-math-import-plan.json` | `pnpm tsx --conditions=react-server scripts/cms/import-rank-math-seo.mts` | No |
| Import (backs up current values to `backups/rank-math-seo-before-*.json` first) | `… import-rank-math-seo.mts --apply` | CMS only |
| Saved-layer check: CMS vs database dump vs WXR | `pnpm tsx --conditions=react-server scripts/cms/verify-rank-math-seo.mts` | No |
| Output check | `pnpm cms:verify-blog` and `pnpm cms:verify-pages` | No |

**Guard.** Before writing, the importer rebuilds each item's `<head>` with the new values and compares it with the live baseline. An item whose printed title, description, robots, canonical, OG/Twitter or keywords would change is **not written**. In the dry run of 2026-12-06, 535/535 passed.

**Intended differences (owner's decisions 2026-12-06):**
- **Keywords:** only the first 5 are kept, as the Rank Math editor shows. 12 items had 6–10 keywords (added while PRO was active). Their schema `keywords` now list 5.
- **Score:** the saved Rank Math score (as on the Rank Math dashboard), not a recalculation.
- **`/subclass-403-visa-australia/` (owner's decision 2026-12-06, replaces 2026-12-05):** the URL serves Elementor page 3582, as Google sees it (imported in exact mode with its own Rank Math values). Blog post 3477 was never shown on the live site; it is in the CMS **Trash** (restorable). Its `legacy_path` was cleared to release the URL, and the old value is in the audit log. Script: `scripts/cms/trash-403-blog-post.mts`.
- **Title field.** Rank Math's `%title%` is the *raw* WordPress title (e.g. `Ali's`), while the page heading is the formatted one (`Ali’s`). On those items the title field holds the template with the raw title, so the printed `<title>` stays exactly the same. `%sitename%` in a saved Rank Math title becomes the WordPress site title (`blogname`), written out like the CMS title template. The CMS site name ("Migration Republic") is the og:site_name.

## Page CSS repair (2026-12-14)

WP Rocket's "Remove Unused CSS" folds each page's own `<style>` blocks and the Elementor
stylesheets into one page-wide `<style id="wpr-usedcss">`, so the page import stored almost
no CSS and the pages rendered unstyled. The CSS is now read from `?nowprocket=1` (WP Rocket's
bypass: the original markup) by `scripts/cms/live-css.mts`, used by the importer and by:

- `scripts/cms/repair-page-css.mts [--apply] [--path=/x/]`: replaces ONLY each page's
  `page_style` block (content, SEO fields and `modified_at` are untouched); backup of the old
  CSS in `backups/page-css-*.json`, audit-log entry per page. Applied to all 413 pages.
  Elementor pages: `.elementor` / `.elementor-{pageId}` selectors map onto `.tpl-exact`.
  HTML-widget pages: the dropped Elementor container's spacing and boxed width go onto
  `.tpl-exact > div`.
- `scripts/cms/build-legacy-theme-css.mts`: generates
  `src/components/website/cms-templates/wp-theme.css`, the site-wide layer every WordPress
  page sits on (Astra, Elementor kit, WP presets, TablePress, Essential Addons, head CSS
  snippets), scoped to `.tpl-exact`. Re-run it if the WordPress theme CSS changes.

On Git Bash, run `--path=` with `MSYS_NO_PATHCONV=1` (otherwise `/x/` becomes a Windows path).
