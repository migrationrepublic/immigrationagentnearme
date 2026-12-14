# Migration Republic Platform — Architecture

**Status:** Phase 1 foundation (2026-11-24). Folder structure, layering and boundaries are **in place and enforced**. Items marked _(planned, Phase N)_ are designed here but not built yet.
**Stack:** Next.js 16.2 (App Router) · React 19 · TypeScript strict · Supabase (Postgres, Auth, Storage) · Vercel.
**Related:** [SEO_MIGRATION_PLAN.md](../SEO_MIGRATION_PLAN.md) · [DATABASE_AUDIT.md](../DATABASE_AUDIT.md) · [DEVELOPMENT_ROADMAP.md](../DEVELOPMENT_ROADMAP.md)

---

## 1. Design goals

| Goal | What it means in practice |
|---|---|
| **SEO equity first** | Every existing URL, title, description, canonical and schema survives byte-for-byte. Complete HTML and metadata in the first response — no client-side rendering of content. |
| **Scale without redesign** | Same architecture from today's ~530 URLs to 2,000, 10,000 and beyond (§6.10). Nothing is "one folder per page". |
| **Fast** | Public pages served from the CDN cache (static HTML), minimal client JavaScript, images from a CDN. |
| **Secure by structure** | The database master key (service role) cannot reach the browser; every server entry point authorizes; RLS as a second wall. |
| **Separate modules** | Website, CMS, CRM, tools and AI assistant evolve independently; boundaries are checked automatically, not by convention. |

---

## 2. Review of the proposed folder structure

Your proposed structure was sound. I kept all of it and changed or added the following, each for a concrete reason:

| Change | Why |
|---|---|
| **Kept** `src/app/{(website),admin,seo-admin,auth,api}` | Route groups give each area its own layout and JS bundle; URLs are unaffected. |
| **Added** `src/app/sign/` (outside `(website)`) | The e-signature page shows private client documents. Keeping it out of the website group means the chatbot and Microsoft Clarity session recording can never load there. |
| **`app/` is routing only** | Pages and route handlers stay thin. Business logic lives in `modules/`, so it can be tested and reused (e.g. the CMS and an import script both call the same content service). |
| **Server Actions live in `modules/<m>/actions/`**, not `app/` | Each action sits next to the service it calls and belongs to exactly one module. |
| **Added** `src/components/ui/` | shadcn/ui primitives (button, accordion…). `components.json` expects this path; `shared/` is for app-level shared pieces (e.g. Clarity). |
| **Added module** `settings` | Business identity (name, MARN, address, phone, logo) is needed by emails, invoices, the website footer and the SEO Organization schema. As part of the CRM it created a CRM ↔ notifications import cycle; as its own base module it removes the cycle. |
| **Kept** `modules/migration` **and** `scripts/` | `modules/migration` holds reusable importer/validator logic (also callable from the CMS, e.g. "re-check this URL"); `scripts/*` are thin command-line wrappers. |
| **`lib/` extended** with `errors/`, `audit/`, `pdf/`, `stripe.ts` | Cross-cutting infrastructure with no business rules. |
| **`lib/supabase/` split into `browser` / `server` / `admin`** (+ `public`, planned) | Different trust levels must be different files: `admin.ts` (service role) is grep-able and guarded by `server-only`. |
| **No barrel `index.ts` files inside modules** | A barrel that re-exports both client and server code makes it easy to pull server code into a browser bundle. Import concrete files instead. |
| **`supabase/legacy/`** | The seven loose SQL files from the repo root, kept for history. Only timestamped files in `supabase/migrations/` are run. |
| **`docs/`** | Architecture and decisions live with the code; old module prompts moved to `docs/legacy/`. |
| Folders with no code yet (`hooks/`, `lib/permissions/`, `lib/validations/`, `tests/e2e/`, `scripts/*`…) | Created when their first file lands (phase noted in §3). Git cannot track empty folders, and placeholder files add noise. Every **module** already has a README describing its ownership. |

---

## 3. Folder structure

```
src/
  app/                              ROUTING ONLY (pages, layouts, route handlers)
    layout.tsx                      root: <html>, font, Vercel Analytics/Speed Insights
    globals.css  error.tsx  robots.ts  sitemap.ts
    (website)/                      public site — own layout (chatbot + Clarity live here only)
      page.tsx  [city]/  blog/  tools/  book/  pricing/  success/  visas/
      [...slug]/                    (planned, Phase 2) single resolver for all CMS URLs
    admin/                          CRM  (/admin)
    seo-admin/                      CMS  (/seo-admin)                 (planned, Phase 3)
    auth/                           shared login for CMS + CRM        (planned, Phase 1b)
    sign/[token]/                   public e-signature portal (no chatbot/Clarity)
    api/                            webhooks + route handlers
  proxy.ts                          (planned) session refresh, legacy WP URL handling (§6.7)

  components/                       UI ONLY — no database access
    ui/                             shadcn primitives
    website/  website/booking/      public site sections, booking widgets
    tools/                          immigration tool UIs
    chatbot/                        AI assistant widget
    shared/                         cross-area pieces (Clarity)
    seo-admin/  crm/                (created with Phase 3 / Phase 6 UI)

  modules/                          BUSINESS LOGIC, one folder per bounded context
    settings/        actions/ services/        business identity & app settings (base module)
    notifications/   email.ts email.service.ts templates/
    seo/             json-ld.ts                metadata, canonical, schema, redirects, sitemaps (Phase 4)
    cms/             legacy/                   content model, editor, publishing (Phase 3)
    crm/             actions/ services/ client/ bookings, payments, customers, invoices, leads, documents, e-signatures
    immigration-tools/ actions/ data/ visa-finder/ stay-longer/ *-data.ts
    auth/                                      login flows, roles & permissions admin (Phase 1b)
    ai-assistant/                              knowledge base, retrieval, chat (Phase 7)
    analytics/                                 events & reporting (Phase 6+)
    migration/                                 WordPress export/import & validation (Phase 5)

  lib/                              INFRASTRUCTURE — no business rules, imports nothing above it
    supabase/  browser.ts  server.ts  admin.ts  storage.service.ts   (+ public.ts, Phase 2)
    auth/      getVerifiedAdminId / requireAdmin  (→ requirePermission, Phase 1b)
    errors/    user-facing error handling + ErrorService
    audit/  pdf/  utils/  stripe.ts
    permissions/  validations/      (created with Phase 1b / Phase 3)
  config/                           env.ts (validated env vars), links.ts  (+ site.ts)
  types/                            shared TypeScript types
  hooks/                            (created with first shared client hook)

supabase/  migrations/ (timestamped, the only thing that runs)  legacy/  seed/ (Phase 1b)
tests/     security/  integration/  helpers/   (+ seo/, e2e/ in Phases 4–5)
scripts/   (+ wordpress-export/ content-import/ url-audit/ seo-validation/ migration-reports/ — Phase 5)
docs/      ARCHITECTURE.md  legacy/
public/    static assets (favicons, images)
```

### Module internal convention

```
modules/<name>/
  actions/     "use server" entry points: authorize → validate (Zod) → call a service. Thin.
  services/    server-only logic and database access (may use the service-role client)
  schemas/     Zod schemas shared by actions, forms and importers
  client/      browser-only helpers (e.g. direct-to-storage upload)
  types.ts     module-specific types (shared types go in src/types/)
  README.md    what the module owns and what it may depend on
```

---

## 4. Layers and enforced boundaries

```
           app/                 routing: pages, layouts, route handlers
             │
       components/              UI only (no DB, no auth, no services)
             │
          modules/              business logic
   crm · cms · immigration-tools · ai-assistant · auth · analytics · migration
             │
        seo · notifications
             │
          settings
             │
   lib/ · config/ · types/      infrastructure
```

A layer may import from layers **below** it only. These rules are **enforced** — they are not just conventions:

| Guard | Enforced by | Verified |
|---|---|---|
| Nothing imports from `app/` | ESLint `no-restricted-imports` ([eslint.config.mjs](../eslint.config.mjs)) | probe files rejected |
| `lib/`, `config/`, `types/` never import modules or components | ESLint | probe rejected |
| Components never import the service-role/server Supabase clients, `lib/auth`, or any `modules/*/services/*` | ESLint | probe rejected |
| Modules never import UI components | ESLint | probe rejected |
| `settings` depends on no module; `notifications`/`seo` only on `settings` | ESLint | probes rejected |
| Service-role client, cookie client and auth helpers can never be bundled into browser code | `import "server-only"` → **build fails** if violated | production build passes |
| Every admin Server Action authorizes itself (Proxy is not a security boundary — Next.js docs) | `requireAdmin()` + 109 tests incl. anonymous-attack tests | `pnpm test` |

---

## 5. Request flows

**Public page (target, Phase 2):** CDN → cached static HTML (built at deploy or regenerated after a CMS publish) → browser. No database call per visit.

**CMS publish (Phase 3–4):** editor saves → `cms` service writes content + revision → `seo` service updates route/metadata → `revalidateTag()` for that URL, its archives and sitemaps → next visitor (or Googlebot) gets fresh HTML.

**CRM action:** browser → Server Action (`modules/crm/actions`) → `requireAdmin()` → Zod validation → service → Supabase.

**Payment:** checkout reserves the slot → Stripe → signature-verified webhook → `BookingService.finalizePaidBooking()` (single idempotent path).

---

## 6. SEO architecture for 2,000+ pages

### 6.1 One URL table is the source of truth
Every public URL is a row in `seo.routes` (_planned, Phase 3_) storing the **exact** path (`/subclass-189-visa/`), the content it shows and its status. URLs are **never computed** from titles or content types — the live site's slugs are irregular (`/subclass-189-visa/`, `/visa-subclass-491-australia/`, `/metallurgist-skills-assessment-483-186-visa/`), and computing them would silently change URLs. A unique index on `path` makes duplicates impossible.

### 6.2 One resolver instead of hundreds of folders
```
app/(website)/
  page.tsx  about/  contact/       hardcoded pages (explicit routes win)
  tools/…  book/…                  app features
  category/[slug]/[[...page]]/     category archives
  [...slug]/page.tsx               everything else: look up path → render the template for its type
```
`[...slug]` loads the route, picks the template (post, occupation, visa subclass, appeal, story, solution, city, page), renders it, and returns:
- **200** with full HTML and metadata;
- a **redirect** if the path is in the redirects table (§6.7);
- a real **404** via `notFound()` otherwise (never a "soft 404");
- **410** for content deliberately removed (only with approval).

Adding the 2,001st page is a database row, not a deploy.

### 6.3 Trailing slashes
WordPress URLs end in `/`. Next.js defaults to no slash and would 308-redirect every page. `trailingSlash: true` is **required** for the Migration Republic site. It is **not switched on yet**, because today this same codebase serves immigrationagentnearme.com, where it would change live URLs. It is switched on together with the decision about that domain (§10).

### 6.4 Rendering and caching
- Public content is read with a **cookie-less** Supabase client (`lib/supabase/public.ts`, anon key + RLS "published rows only"). Reading cookies makes a page dynamic and uncacheable, so the public site never uses the cookie client.
- **Build:** pre-render every published URL (`generateStaticParams` from `seo.routes`). At about 2,000 pages × a single indexed query each, that takes a few minutes. Above an agreed size (`PRERENDER_LIMIT`, initially unlimited), pre-render the top pages by traffic and let the rest render on first request.
- **After deploy:** `dynamicParams = true` — a URL not pre-rendered is rendered once, then served from cache (ISR). Googlebot always receives complete HTML.
- **Invalidation by tag, not by timer:** content reads are tagged `route:<path>`, `content:<id>`, `type:<type>`, `menu`, `settings`, `sitemap`. Publishing calls `revalidateTag(tag, "max")` (the Next.js 16 two-argument form). There are no fixed `revalidate = 3600` timers on CMS pages.
- **Cache Components** (`cacheComponents: true`, `'use cache'` + `cacheTag` + `cacheLife`) is Next 16's model and the target for the public site. It is a global switch that removes the `revalidate`/`dynamic` page options the current pages use, so it is adopted **in Phase 2 when the public pages are rebuilt**, not retrofitted now.

### 6.5 Metadata
`generateMetadata` reads the **stored, final** title, description, canonical, robots and Open Graph values for that URL. For migrated pages these are the exact strings captured from the live site. Templates apply only to new content. Everything is in the initial HTML.

**Noindex safety:**
1. `index, follow, max-image-preview:large…` is the default.
2. `noindex` exists only as a per-URL database flag, settable only with the SEO permission, and every change is audit-logged.
3. Preview and staging deployments send `X-Robots-Tag: noindex` from the environment, never from content.
4. A CI test fails the build if production would emit `noindex` for a URL not flagged in the database.

### 6.6 Structured data
`modules/seo` builds JSON-LD on the server (Organization from `settings`, BlogPosting/Article, LocalBusiness for city pages, FAQ, Breadcrumb). Per-URL overrides are stored as validated JSON. The current `json-ld.ts` (city pages) is the seed of this engine.

### 6.7 Redirects at scale — three tiers, zero cost for normal pages
1. **`proxy.ts`** (Node runtime, no database): pattern rules for legacy WordPress URLs (`?p=123`, `/feed/`, `/wp-admin`, `/wp-login.php`, attachment pages) and the `/wp-content/uploads/*` rewrite.
2. **Database redirects** (old slugs, consolidations), checked **only when the resolver misses** — just before returning 404. Live pages never pay for a redirect lookup, and the table can hold 100,000 rows.
3. `next.config` `redirects()` only for a handful of permanent, code-level rules.

Chains are flattened when saved, so every redirect is a single hop.

### 6.8 Sitemaps and robots
- The **same URLs Google already knows**: `/sitemap_index.xml` → `/post-sitemap.xml`, `/page-sitemap1.xml`, … — as route handlers. The built-in `generateSitemaps` only serves `/sitemap/[id].xml` and cannot reproduce WordPress's file names.
- They are generated from `seo.routes` and contain only URLs that are indexable, canonical-to-self and 200.
- Each file holds 1,000 URLs (Google allows 50,000; smaller files regenerate faster). `lastmod` is the real `updated_at`, never "now".
- Sitemaps are cached with the `sitemap` tag and refreshed on publish.
- `robots.txt` matches today's rules plus `Disallow: /admin/ /seo-admin/ /api/ /sign/`. `llms.txt` is generated from the CMS.

### 6.9 Images and performance
- Media keeps its WordPress paths (`/wp-content/uploads/2026/05/x.webp`), rewritten to a public Supabase Storage bucket behind the CDN. Image URLs never change.
- `next/image` with explicit dimensions (no layout shift) and AVIF/WebP.
- Server Components by default. Client JavaScript only for interactive islands (tools, booking, chatbot — lazy-loaded).
- Budgets per template, checked in CI: LCP < 2.5 s, CLS < 0.1, INP < 200 ms, first-load JS ≤ 150 KB on content templates.

### 6.10 Capacity plan

| Published URLs | Build | Sitemaps | Database | Change needed |
|---|---|---|---|---|
| ~530 (today) | all pre-rendered, ~1 min | 1 index + 1 file per type | trivial | none |
| 2,000 | all pre-rendered, ~3–5 min | ≈ 4–6 files | trivial (indexed lookups) | none |
| 10,000 | pre-render top N; rest ISR | ≈ 12 files | trivial | set `PRERENDER_LIMIT` |
| 50,000+ | top N + ISR | ≈ 55 files | add read replica if editors are heavy | consider a dedicated search index for archives |

Postgres handles 2,000–50,000 content rows easily with the indexes in §7. The constraints that matter at scale are build time and cache invalidation, and both are handled above.

---

## 7. Data architecture (target)

Postgres schemas give logical separation (decision recorded in [DATABASE_AUDIT.md §7](../DATABASE_AUDIT.md)). Existing CRM tables stay in `public` until an approved migration moves them.

| Schema | Key tables (planned) | Notes |
|---|---|---|
| `app_auth` | roles, permissions, role_permissions, user_roles, profiles | One Supabase Auth identity. `has_permission()` is used inside RLS. |
| `cms` | content, content_revisions, terms, content_terms, authors, media, menus, settings | `content`: `type`, `status` (draft/scheduled/published/archived), `published_at`, `fields jsonb` (validated by per-type Zod schemas), `blocks jsonb`, `legacy_html`, `wp_id` (unique — makes imports re-runnable). Index `(type, status, published_at desc)`. |
| `seo` | routes, metadata, redirects, sitemap_config, validation_results | `routes.path` UNIQUE, `redirects.source_path` UNIQUE |
| `crm` | leads, pipelines, stages, activities, tasks | New CRM tables (Phase 6). Existing bookings/invoices/customers stay in `public`. |
| `ai` | kb_documents, kb_chunks (pgvector), conversations, messages, handoffs | Phase 7 |
| `analytics`, `audit` | events, audit_logs | |
| `migration` | url_inventory, link_graph | Phase 5 baseline and diffs |

**Why one `content` table with typed `fields`** rather than a table per type: every type shares routing, SEO, revisions, publishing and search. Type-specific data (an occupation's ANZSCO code and assessing authority, a visa's subclass number) lives in `fields`, validated by Zod and indexed with expression indexes when it is queried. A new content type is a schema plus a template — no new table, route or folder.

---

## 8. Authentication and security

- **One identity** (Supabase Auth) for CMS and CRM. Access is granted through roles and permissions (`cms.*`, `crm.*`) — _Phase 1b_. Today: `admins` table + `requireAdmin()`.
- **Defence in depth:**
  1. `proxy.ts` refreshes the session and gives a fast redirect to the login page (convenience only).
  2. Every page, Server Action and route handler checks the user's identity (`getClaims()`) and their permission.
  3. RLS on every table, for anything running with a user session.
  4. The service-role client is confined to `services/` and webhooks, behind `server-only`.
- Webhooks verify signatures (Stripe today; WordPress/Meta hardening is pending).
- Public signing works by token only. Public content reads use the anon key under RLS.

---

## 9. Environments, migrations, testing

| | Local | Preview (every branch) | Production |
|---|---|---|---|
| Supabase | staging project | staging project | production project |
| Stripe | test keys | test keys | live keys |
| Indexing | `noindex` | `noindex` header | indexable |

- **Database changes:** timestamped files in `supabase/migrations/`, applied to staging first, then to production with approval. Never through the SQL editor.
- **Tests:** `pnpm test` (Vitest) — `tests/security` (authorization, tokens), `tests/integration` (booking, payments). Phases 4–5 add `tests/seo` (crawl and metadata diff against the live baseline) and `tests/e2e` (Playwright).
- **CI** _(planned)_: typecheck, lint (incl. boundaries), tests, build — required before merge.

---

## 10. Decisions log

| # | Decision | Status |
|---|---|---|
| D1 | `src/` + route groups + modules as above | **Done** (2026-11-24) |
| D2 | Layer and module boundaries enforced by ESLint + `server-only` | **Done** |
| D3 | Chatbot and Clarity load only on public website routes | **Done** (side effect: Clarity no longer records `/sign/*`) |
| D4 | Exact-path route table + single resolver; no computed URLs | Designed (Phase 2–3) |
| D5 | `trailingSlash: true` | **Waiting on you** — tied to the immigrationagentnearme.com decision |
| D6 | Cache Components adopted with the Phase 2 public rebuild | Designed |
| D7 | WordPress-compatible sitemap file names via route handlers | Designed (Phase 4) |
| D8 | Separate Postgres schemas for new domains | **Revised for the CMS:** the SEO Admin spec prescribes `seo_`-prefixed tables in `public`. They are locked down the same way (RLS on, no policies, no `anon`/`authenticated` grants, service role only). Other new domains are still to be decided. |
| D9 | CMS built to `seo-admin-build-prompt.md`, adapted only where the live site differs (URLs, post types…) | **In progress** — see [docs/cms/README.md](cms/README.md) |

---

## 11. Restructure log (2026-11-24)

178 files moved by a scripted codemod. All 295 imports were rewritten automatically and verified by the TypeScript compiler. The production route table was compared before and after: **46/46 routes identical**, same render modes. Main moves:

| Before | After |
|---|---|
| `app/<public pages>` | `src/app/(website)/…` (URLs unchanged) |
| `app/admin`, `app/api`, `app/sign` | `src/app/…` |
| `app/actions/*.ts` | `src/modules/crm/actions/*`, `src/modules/settings/actions/settings.ts`, `src/modules/immigration-tools/actions/tools.ts` |
| `lib/services/*` | `src/modules/crm/services/*`, `src/modules/settings/services/settings.service.ts`, `src/modules/notifications/email.service.ts`, `src/lib/{supabase,audit,errors}/…` |
| `lib/supabase.ts`, `lib/supabase-server.ts` | `src/lib/supabase/browser.ts`, `server.ts` (cookie client) + `admin.ts` (service role) |
| `lib/env.ts`, `lib/links.ts` | `src/config/` |
| `lib/tools/*`, `data/csol-occupations.ts` | `src/modules/immigration-tools/…` |
| `lib/getContent.ts`, `lib/wordpress.ts`, `lib/visa-data.ts`, `data/{cities,parsed-content}` | `src/modules/cms/legacy/…` (immigrationagentnearme content; replaced by the CMS) |
| `lib/schema.ts` | `src/modules/seo/json-ld.ts` |
| `emails/*`, `lib/email.ts` | `src/modules/notifications/…` |
| `components/*` | `src/components/{website,website/booking,chatbot,shared,tools,ui}/…` |
| Root `*.sql` | `supabase/legacy/` |
| Root module prompts + old audit | `docs/legacy/` |
| `app/actions/email.ts`, `lib/constants.ts` | removed (empty files) |
