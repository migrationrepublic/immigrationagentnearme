# DEVELOPMENT_ROADMAP.md — Migration Republic Platform

> **Note (2026-11-24):** file paths in this report refer to the codebase layout *before* the Phase 1 `src/` restructure. See [docs/ARCHITECTURE.md §11](docs/ARCHITECTURE.md) for where each file moved.

**Date:** 2026-11-24 · Based on [PROJECT_AUDIT.md](PROJECT_AUDIT.md), [EXISTING_FEATURES.md](EXISTING_FEATURES.md), [DATABASE_AUDIT.md](DATABASE_AUDIT.md), [SEO_MIGRATION_PLAN.md](SEO_MIGRATION_PLAN.md).

Every phase ends with: modified-file list, test results, remaining issues, and **an explicit approval gate**. No push to `main`, no production deploy, no DNS change and no production DB change without written approval. Work happens on feature branches; database changes go to a **staging** Supabase project first.

---

## Phase 0 — Repository Audit ✅ (this delivery)
Deliverables: the five reports. No code or DB changes.

## Phase 0.5 — Security hotfix (recommended, needs approval)
Production currently has exploitable issues (PROJECT_AUDIT C-1…C-3, H-1…H-5). These are small, contained fixes to existing code and should not wait for the rebuild.

| Fix | Scope |
|---|---|
| One `requireAdmin()` helper using `supabase.auth.getClaims()` (verified JWT) + `admins` lookup; replace `getSession()` in `admin.ts` and the invoice PDF route | `lib/auth`, 5 action files, 1 route |
| Add auth to every action in `document.ts`, admin actions in `signature.ts`, all of `storage.ts`; bucket/path allow-list for signed URLs/uploads | 3 files |
| Bind public signing to the **token** (not request id); reject terminal statuses; server-authoritative field placement | `signature.ts`, `signature.service.ts`, `/sign/[token]` |
| Make Stripe bypass explicit opt-in (e.g. dev-only flag) instead of fail-open | `booking.ts` |
| Rate limit + size limits + server-side history validation on `/api/chat`; remove raw errors | `api/chat` |
| Timing-safe WP webhook secret (header-based, keep query param temporarily for compatibility); Meta webhook fail-closed; stop logging PII | 2 routes, 1 service |
| Exclude Clarity and ChatBot from `/admin` and `/sign` | root layout |

Acceptance: manual exploit attempts fail; existing admin, booking, signing flows still work end-to-end on staging. **Out of scope:** DB changes (public INSERT policies removal can be a separate approved migration).

## Phase 1 — Architecture & Foundation
1. **Live DB baseline:** introspect production (read-only) → single timestamped baseline migration matching reality → move root SQL to `supabase/legacy/`. Create staging Supabase project from migrations.
2. **Folder structure** (single mechanical move, its own commit; `@/*` alias re-pointed so imports don't change):
   ```
   src/
     app/(website)/  app/admin/  app/seo-admin/  app/auth/  app/api/
     components/{website,seo-admin,crm,tools,chatbot,shared,ui}
     modules/{auth,cms,seo,crm,immigration-tools,ai-assistant,notifications,analytics,migration}
     lib/{supabase,auth,permissions,validations,utils}
     hooks/ types/ config/
   supabase/{migrations,seed,legacy}
   tests/{e2e,integration,seo,security}
   scripts/{wordpress-export,content-import,url-audit,seo-validation,migration-reports}
   ```
   Existing `lib/services/*` move into the matching `modules/*` unchanged.
3. **Auth & RBAC:** `app_auth` schema — `roles`, `permissions`, `role_permissions`, `user_roles`, `profiles`; `has_permission()` SQL helper for RLS; server helpers `requireUser()`, `requirePermission('cms.posts.publish')`. Separate permission namespaces `cms.*` and `crm.*`. Existing `admins` rows migrated to a `super_admin` role (additive; `admins` table kept).
4. **Proxy/middleware:** session refresh + coarse gate for `/admin`, `/seo-admin`; real authorization stays server-side in every action/route/page.
5. **Shared login** at `/auth/login` (server action, rate-limited, user-friendly errors), used by both CMS and CRM.
6. **Environments:** `.env.example`, env validation per environment, Vercel env scopes (preview → staging Supabase, production → prod), `X-Robots-Tag: noindex` on non-production.
7. **Quality gates:** fix ESLint errors, add Vitest (unit/integration) + Playwright (e2e), GitHub Actions CI (typecheck, lint, test). Security headers (CSP, HSTS, frame-ancestors).
8. `next.config.ts`: `trailingSlash: true` **(only once the public-site domain decision is made — it changes current immigrationagentnearme.com URLs)**.

Acceptance: CRM works unchanged behind new auth; permission tests prove a CMS-only user cannot reach CRM actions and vice-versa (tests/security).

## Phase 2 — Public Website
Design system (tokens, typography, components), header/nav/footer from CMS menus, hardcoded Home/About/Contact, dynamic templates per content type (Post, Page, Occupation, Visa Subclass, Appeal, Success Story/Case Study, Visa Solution, City), category archive, blog index, root resolver `[...slug]`, 404/error pages, responsive + accessibility (WCAG 2.1 AA). Templates render from seeded sample content until Phase 5.

## Phase 3 — Custom CMS (`/seo-admin`)
Dashboard; content list/editor per type (block editor incl. "legacy HTML" block); draft/published/scheduled (cron via Vercel Cron or `pg_cron`); revisions + restore; categories, tags, authors; media library on Supabase Storage (incl. `/wp-content/uploads` paths); internal-link picker; preview tokens; CMS users & roles UI; CMS settings (site name, menus, defaults). All mutations audited.

## Phase 4 — SEO Infrastructure
Metadata engine (stored rendered values + templates for new content); canonical management; schema engine (Organization, LocalBusiness, Article/BlogPosting, FAQ, Breadcrumb, per-record overrides); redirect manager (301/302/410, chains detection) applied in proxy; sitemap index + per-type sitemaps; robots.txt; llms.txt; indexing controls with noindex safeguards; SEO validation dashboard in CMS.

## Phase 5 — Content Migration
`scripts/wordpress-export` (REST + Rank Math + old slugs + media), baseline crawl, classification CSV **for your review**, `content-import` (idempotent, re-runnable, keyed on WP ID), media import, redirect import, full validation run (SEO plan §9) with per-URL report. Iterate until 100% parity; then delta import at freeze.

## Phase 6 — CRM & Tools
Unified Leads (website, tool, Meta, chatbot) with pipeline stages, activities, tasks, appointments (built on bookings), reports, CRM users/permissions; transactional RPCs for booking/availability/invoice; pagination + DB-side dashboard aggregates; tools moved to `modules/immigration-tools`, linked from MR content, tool data editable via CMS where practical; immigrationagentnearme.com redirects per decision.

## Phase 7 — AI Chatbot
pgvector knowledge base built from published CMS content (+ curated docs), chunking/embedding pipeline on publish, retrieval with source citations (links to MR pages), persisted conversations, lead-qualification flow → CRM lead, human handoff (email/CRM task + business-hours messaging), mandatory disclaimer ("general information, not migration advice; no eligibility guarantees"), guardrails, rate limiting, abuse logging, evaluation set.

## Phase 8 — QA & Production Deployment
Functional, security (authz matrix, RLS tests, OWASP checks), SEO crawl + URL/metadata comparison, performance/CWV, mobile, DB, conversion (forms/booking/payments in Stripe test mode), analytics verification; cut-over per SEO plan §10. **Launch only on your explicit approval.**

---

## Dependencies & sequencing

```
0.5 Security ─┐
              ├─> 1 Foundation ─> 2 Website ─┐
              │                  3 CMS ───────┼─> 4 SEO ─> 5 Migration ─┐
              │                               │                        ├─> 8 QA/Launch
              └──────────────────> 6 CRM/Tools (can run parallel to 3–5)┤
                                   7 Chatbot (needs CMS content) ───────┘
```

---

## Decisions I need from you before Phase 1

1. **Phase 0.5:** approve fixing the critical security issues in the current production code first?
2. **immigrationagentnearme.com future:** (A) 301 everything to Migration Republic *(recommended)*, (B) keep as a separate site, (C) retire.
3. **Content counts/classification:** live site shows ~282 occupation pages (brief: 237), ~54 visa-subclass pages (brief: 100), 13 appeal/review pages (brief: 9), 117 posts (brief: 150+). Are other sources expected (e.g. drafts, another site), or do the live numbers govern?
4. **`/subclass-403-visa-australia/` collision** (post 3477 vs page 3582): which should own the URL?
5. **Staging infrastructure:** may I plan for a separate staging Supabase project and Vercel preview environment? Who can provide live-DB read access for the baseline?
6. **Database separation:** approve separate Postgres schemas (`cms`, `seo`, `crm`, `ai`, `analytics`, `audit`, `app_auth`) for new modules, leaving existing tables in `public`?
7. **AI provider:** keep Google Gemini (existing key/integration) or choose another provider for Phase 7? Embedding provider choice follows.
8. **Search Console / Analytics access** (or exports) for the SEO baseline and prioritisation.
9. **Folder move to `src/`:** approve the one-time mechanical move in Phase 1?
