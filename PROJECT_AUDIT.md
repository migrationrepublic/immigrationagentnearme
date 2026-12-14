# PROJECT_AUDIT.md — Phase 0 Repository Audit

> **Note (2026-11-24):** file paths in this report refer to the codebase layout *before* the Phase 1 `src/` restructure. See [docs/ARCHITECTURE.md §11](docs/ARCHITECTURE.md) for where each file moved.

**Project:** immigrationagentnearme.com → Migration Republic platform
**Audit date:** 2026-11-24
**Scope:** Read-only inspection of this repository (`main` @ `dd95b0b`, clean tree) plus a read-only inventory of the live WordPress site at migrationrepublic.com.au, taken through the connected WordPress/Rank Math API.
**Changes made:** None to application code, configuration or database. Only these five report files were added.

Companion reports: [EXISTING_FEATURES.md](EXISTING_FEATURES.md) · [DATABASE_AUDIT.md](DATABASE_AUDIT.md) · [SEO_MIGRATION_PLAN.md](SEO_MIGRATION_PLAN.md) · [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md)

---

## 1. Executive summary

1. **The codebase is a working booking + back-office app, not a CMS.** It has a strong CRM-adjacent admin (bookings, availability, customers, invoices, leads, documents, e-signatures, settings), 14 immigration tools, Stripe payments and Resend email. It has **no CMS, no content database, no role/permission system and no middleware**. Public content comes from a local JSON file (city pages) and a WordPress REST API (blog).
2. **There are live, exploitable security issues in production today.** Several Server Actions use the Supabase **service-role** client with **no authorization check**. Admin authorization trusts an **unverified cookie session**. Details are in §6. I recommend fixing these before Phase 1 begins (see the roadmap, "Phase 0.5"), with your approval.
3. **The SEO migration is larger and less structured than the brief assumes.** The live WordPress site has **117 published posts and 414 published pages**. Every one of them sits at a **flat root URL with a trailing slash** (`/%postname%/`), and there are **no custom post types**. "Skill Occupations", "Visa Subclasses", "Appeals", "Success Stories" and "City pages" are all ordinary WordPress pages, distinguishable only by slug. Content is built with **Elementor Pro**. See [SEO_MIGRATION_PLAN.md](SEO_MIGRATION_PLAN.md).
4. **The live counts differ from the brief.** For example, there are about 54 visa-subclass pages (brief: 100) and 13 appeal/review pages (brief: 9). Blog posts number 117 published plus 6 drafts (brief: 150+). These need your confirmation before the content model is finalised.
5. **The database cannot be reproduced from version control.** Five modules' schemas live as loose SQL files at the repo root rather than in `supabase/migrations/`. One migration is explicitly marked "NOT YET APPLIED". See [DATABASE_AUDIT.md](DATABASE_AUDIT.md).

---

## 2. Technology stack (as installed)

| Area | What is in use | Notes |
|---|---|---|
| Framework | Next.js `^16.2.4` (App Router), React `19.2.3` | No `middleware.ts` / `proxy.ts` exists |
| Language | TypeScript `^5`, `strict: true` | `tsc --noEmit` **passes** |
| Styling/UI | Tailwind CSS v4, shadcn (`radix-nova` style), Radix UI, lucide-react, tw-animate-css | Only 2 shadcn primitives present (`button`, `accordion`) |
| Database/Auth/Storage | Supabase via `@supabase/ssr ^0.10.2`, `@supabase/supabase-js ^2.105.1` | Email/password auth, admin-only |
| Payments | Stripe `^22.1.0` (Checkout + webhook) | API version `2026-04-22.dahlia` |
| Email | Resend `^6.1.3`, `@react-email/render` | Two parallel email modules (see §7) |
| PDF | `@cantoo/pdf-lib 2.11.1` **and** `pdf-lib ^1.17.1`; PDF.js loaded from a CDN at runtime | Two PDF libraries installed |
| AI | Google Gemini REST API (no SDK), called directly from `/api/chat` | Hardcoded system prompt, no retrieval |
| Validation | Zod `^4.3.6` | Used in most server actions |
| Analytics | Vercel Analytics, Vercel Speed Insights, Microsoft Clarity | `@next/third-parties` is installed but **unused** |
| Package manager | pnpm (`pnpm-lock.yaml`, `pnpm-workspace.yaml`) | `README.md` is the default create-next-app text |
| Lint | ESLint 9 + `eslint-config-next` | **19 errors, 32 warnings** (26 files) |
| Tests | None wired up | No `test` script; one stray `invoicePdf.service.test.ts` at root, ad-hoc `scripts/test_services.ts` |
| Hosting | Vercel (per brief) | **No `vercel.json`**, no `.vercel/` link, no cron, no `runtime`/`maxDuration` exports |

---

## 3. Repository structure

```
app/
  [city]/            7 city landing pages (SSG from data/parsed-content.json)
  actions/           Server Actions — admin, booking, customer, document, invoice, settings, signature, storage, tools, websiteLead (+ empty email.ts)
  admin/             CRM/back-office (12 sections, ALL client components)
  api/               chat, invoices/[id]/pdf, meta-leadgen-webhook, stripe/webhook, wordpress-webhook
  blog/, blog/[slug] WordPress REST-driven blog
  book/[plan], pricing, success   Consultation booking + Stripe
  sign/[token]       Public e-signature page (1,574 lines)
  tools/             14 immigration tools + hub
  visas/             Static visa directory
  layout.tsx, page.tsx, robots.ts, sitemap.ts, error.tsx, globals.css
components/          Website sections, ChatBot, tools/{shared,visa-finder,stay-longer}, ui/
lib/                 env, errors, supabase clients, services/ (15 services), tools/ (tool engines + data), types/
emails/              React Email templates
data/                cities.ts, csol-occupations.ts, parsed-content.json (city/home copy)
supabase/migrations/ 6 SQL files (1 init + 5 add-ons, non-timestamped)
scripts/, scratch/   parseTXT.js, test_services.ts; scratch is git-ignored
*.sql (root)         schema.sql, fix_database.sql, tool_leads_schema.sql, website_leads_schema.sql,
                     customers_schema.sql, invoices_schema.sql, app_settings_schema.sql
*.md (root)          auditreport.md (prior audit, 2026-09-20), INVOICE/SIGNATURE module prompts, newtoolreadme.md
```

**Observations**

- There is no `src/` directory, no route groups and no module boundaries. Public site, admin, tools and signing all share one root layout ([app/layout.tsx](app/layout.tsx)).
- That root layout injects **ChatBot and Microsoft Clarity on every route**, including `/admin/*` and `/sign/[token]`. Clarity session recordings can therefore capture CRM data and client documents being signed (§6, M-3).
- Business logic is reasonably layered (`app/actions` → `lib/services`). That layering is worth keeping: it maps cleanly onto the target `modules/` structure.
- Stray artefacts at the root should be moved or removed in Phase 1, with approval: `check-invoice.pdf`, `runPdfCheck.mjs`, `invoicePdf.service.test.ts`, `tsconfig.tsbuildinfo`, and the seven loose `.sql` files.

---

## 4. Routes

See [EXISTING_FEATURES.md](EXISTING_FEATURES.md) for the full feature inventory. Summary:

| Type | Count | Rendering |
|---|---|---|
| Public marketing pages | `/`, `/[city]` ×7, `/visas`, `/pricing` | SSG / ISR (`pricing` revalidates every 3600 s) |
| Blog | `/blog`, `/blog/[slug]` | ISR 3600 s; `generateStaticParams` pre-builds only the latest 10 posts |
| Tools | `/tools` + 14 tool routes | Client components with per-tool `layout.tsx` metadata |
| Booking | `/book/[plan]`, `/success` | Client-heavy |
| Signing | `/sign/[token]` | Client component, token-gated |
| Admin | `/admin` + 11 sub-sections | **Client-rendered**, gated in the browser only (§5) |
| API | 5 route handlers | Node runtime (default) |

**Routing conflict to note for the migration.** `app/[city]/page.tsx` is a root-level dynamic segment. The Migration Republic site serves ~530 posts and pages at root-level slugs. The new site will need **one root resolver** backed by a route table rather than per-type folders (see SEO plan §4).

---

## 5. Authentication and authorization (current state)

| Aspect | Current implementation | Assessment |
|---|---|---|
| Identity | Supabase Auth email/password, signed in **from the browser** in [app/admin/layout.tsx](app/admin/layout.tsx) (`signInWithPassword`) | Works; raw auth errors are shown with `alert()` |
| Admin check | `admins` table lookup by user id ([app/actions/admin.ts:33-66](app/actions/admin.ts#L33-L66)) | Single role. `admins.role` exists but is never read |
| Session verification | `supabase.auth.getSession()` on the server ([admin.ts:43](app/actions/admin.ts#L43), [api/invoices/[id]/pdf/route.ts:18](app/api/invoices/[id]/pdf/route.ts#L18)) | **Not verified.** Supabase documents that cookie `getSession()` data must not be trusted for authorization; use `getClaims()` (JWKS-verified) or `getUser()` |
| Route protection | Client-side only (`useEffect` in admin layout); **no middleware/proxy** | All admin JavaScript, including Server Action IDs, is downloadable by anyone |
| Per-action checks | Present in `admin.ts`, `invoice.ts`, `customer.ts`, `settings.ts`, part of `storage.ts`. **Absent** in `document.ts`, `signature.ts` and most of `storage.ts` | See §6 C-1 |
| Data access | Almost everything uses the **service-role** client (`supabaseServer`), so RLS is bypassed | RLS policies exist but are not the effective control |
| RBAC / permissions | None | Must be built for CMS vs CRM separation |
| Duplication | `verifyAdmin()` is re-implemented in 4 action files | Consolidate into one `requireRole()` helper |

---

## 6. Security findings

Severity reflects exploitability and impact on a production system holding client identity documents and payments. Several items were first raised in the prior internal audit ([auditreport.md](auditreport.md), 2026-09-20). I re-verified each against the current code. **Items marked "still present" were not fixed by the commits since then.**

### Critical

**C-1. Unauthenticated Server Actions run with the service-role key (still present).**
Server Actions are public HTTP endpoints, and their IDs are shipped in the client bundles of the admin pages.
- [app/actions/document.ts](app/actions/document.ts): `uploadDocumentAction`, `reviewDocumentAction` (approve/reject client documents), `extractPdfFieldsAction`, `saveFieldMappingsAction`, `previewFillPdfAction`, `generateFilledDocumentAction`, `mergePdfsAction`. **None check auth.**
- [app/actions/signature.ts](app/actions/signature.ts): `createSignatureRequestAction` (sends emails from our domain), `sendSignatureReminderAction`, `getSignatureRequestsByDocumentAction` (**returns full rows including signing tokens**) and `sendSignatureRequestsAction`. **None check auth.**
- [app/actions/storage.ts](app/actions/storage.ts): `getSignedUrlAction` issues signed download URLs for **any bucket and any path**, with no auth ([line 82](app/actions/storage.ts#L82)). `uploadFileAction` checks auth only for the `templates` bucket and uploads with `upsert: true` ([storage.service.ts:26](lib/services/storage.service.ts#L26)), so anyone can overwrite files in `documents`, `signed` or `signatures`.
- **Impact:** reading and overwriting private client documents, forging approvals and signatures, and sending email from the business domain.

**C-2. Admin authorization trusts unverified session data (still present).** See §5. The `admins` lookup is only as trustworthy as the user id it is given, and `getSession()` does not verify the JWT signature.

**C-3. Public signing is not bound to the token (still present).** `updateSignatureStatusAction` accepts `request_id` instead of the signing token ([signature.ts:106](app/actions/signature.ts#L106)). It also accepts field placements from the browser as authoritative. Combined with C-1 (which leaks request ids and tokens), any signature request can be signed or declined by a third party.

### High

**H-1. Payment flow fails open and can double-book.**
- If `STRIPE_SECRET_KEY` is missing or does not start with `sk_`, `createCheckoutSession` **creates a confirmed booking and marks its invoice paid without payment** ([app/actions/booking.ts:72-117](app/actions/booking.ts#L72-L117)). A mis-set environment variable on Vercel would give away free consultations.
- The slot is not reserved before checkout, and the database-level unique index that would prevent double-booking is **documented as not applied** ([supabase/migrations/prevent_cross_type_double_booking.sql](supabase/migrations/prevent_cross_type_double_booking.sql)).

**H-2. `/api/chat` is an open, unmetered LLM proxy.** [app/api/chat/route.ts](app/api/chat/route.ts) has no rate limit, message-count limit or size limit. It accepts client-supplied `assistant` turns, which allows prompt injection, and it returns raw error messages. It also puts the Gemini key in the request URL query string, and it tries four models in sequence, so one failure costs up to four calls.

**H-3. Public lead endpoints allow spam and email abuse.** `submitToolLead` ([app/actions/tools.ts](app/actions/tools.ts)) and `createWebsiteLeadAction` have no rate limit, captcha or honeypot. `submitToolLead` emails **any address the caller supplies**, which can harm Resend sender reputation. It also returns raw database error messages to the browser, contrary to the project's [user-friendly-errors rule](lib/errors.ts).

**H-4. Public `INSERT … WITH CHECK (true)` RLS policies** on `website_leads` and `tool_submissions`. With the public anon key, anyone can insert rows directly into the database, bypassing validation. The app already uses the service role for these inserts, so the policies serve no purpose.

**H-5. Webhook hardening.**
- The WordPress webhook secret is passed in the **query string** (it ends up in access logs) and compared with `!==`, which is not timing-safe ([wordpress-webhook/route.ts:11](app/api/wordpress-webhook/route.ts#L11)). The full payload, including personal data, is logged ([wordpress.service.ts:82](lib/services/wordpress.service.ts#L82)).
- The Meta webhook **skips signature verification when `META_APP_SECRET` is unset** (fail-open, [meta-leadgen-webhook/route.ts:33](app/api/meta-leadgen-webhook/route.ts#L33)).

### Medium

- **M-1.** There is no server-side gate on `/admin`: no middleware, and the layout is a client component. Login happens client-side, with no MFA and no lockout beyond Supabase defaults.
- **M-2.** Unsanitised HTML is rendered with `dangerouslySetInnerHTML` from WordPress (`WPContentRenderer`, `BlogCard`, blog title). The source is a **Hostinger staging host** ([lib/wordpress.ts:1-2](lib/wordpress.ts#L1-L2)). If that host is compromised, this becomes stored XSS on the public site.
- **M-3.** Microsoft Clarity and the AI ChatBot load on `/admin` and `/sign/[token]` (root layout). Session replay of CRM screens and client documents is a privacy and compliance risk (Australian Privacy Principles).
- **M-4.** A fallback Microsoft Teams meeting link, including its passcode, is hardcoded in [lib/env.ts](lib/env.ts).
- **M-5.** From the prior audit, not re-tested in depth: spreadsheet/HTML injection in the bookings Excel export; PDF.js loaded from a CDN without Subresource Integrity (SRI); non-transactional invoice and availability writes.

### Low / hygiene

- `.env.local` is git-ignored and **was never committed**. A pattern scan of full git history found only placeholder keys in a test script. ✅
- The service-role client is only reachable from `lib/supabase-server.ts`, which imports `next/headers` and therefore cannot be bundled client-side. ✅
- There are 145+ hardcoded absolute URLs (126 × migrationrepublic.com.au, 19 × immigrationagentnearme.com, across 13+ files).
- There are no security headers (CSP, HSTS, frame-ancestors) because no `headers()` is configured in `next.config.ts`.

---

## 7. Code quality and maintainability

| Finding | Detail |
|---|---|
| Duplicate modules | Two WordPress clients pointing at **different hosts**: [lib/wordpress.ts](lib/wordpress.ts) (Hostinger staging) and [lib/services/wordpress.service.ts](lib/services/wordpress.service.ts) (live site). Two email layers: [lib/email.ts](lib/email.ts) and [lib/services/email.service.ts](lib/services/email.service.ts). Two PDF libraries. |
| Very large client components | `sign/[token]/page.tsx` (1,574 lines), `admin/pdf-editor` (1,450), `admin/signature-requests` (1,242), `admin/bookings` (1,023), `admin/invoices/[id]` (1,014) |
| Lint | 19 errors / 32 warnings, mostly unused vars, `any`, and `<img>` usage |
| Tests | No test runner, no e2e, no CI. Critical flows (payment, availability, invoices, signing) are untested |
| Empty files | `app/actions/email.ts`, `lib/constants.ts` |
| Error handling | Good shared utility ([lib/errors.ts](lib/errors.ts)), but inconsistently applied: chat, tools, booking and webhooks return raw messages |
| Pagination | All admin lists load entire tables (noted in prior audit) |

---

## 8. Deployment and configuration

| Item | Status |
|---|---|
| Environment variables | 16 variables, Zod-validated in [lib/env.ts](lib/env.ts) (names listed in [DATABASE_AUDIT.md §8](DATABASE_AUDIT.md)). `NEXT_PUBLIC_APP_URL` falls back to `https://immigrationagentnearme.com` |
| Environments | One `.env.local`. **No evidence of a separate staging Supabase project or staging Stripe/Resend keys** — to confirm |
| `next.config.ts` | Only `images.remotePatterns` (Hostinger staging, Unsplash, migrationrepublic.com.au). No `trailingSlash`, redirects, headers or `serverActions.bodySizeLimit` |
| Vercel | No `vercel.json`; settings live only in the Vercel dashboard. Needs a manual review of domains, env scopes and the production branch (I have no access) |
| Git remote | `github.com/B-JCoder/immigrationagentnearme` |
| Local build note | `next build` must run from an uppercase `C:\` path on this machine (known Windows path-case issue) |

---

## 9. Risks for the Migration Republic programme

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Live security holes (C-1 to C-3) exploited during a long rebuild | Medium | Severe | Phase 0.5 hotfix before Phase 1 |
| R2 | Trailing-slash and URL drift (Next.js defaults to no trailing slash; WordPress uses one) | High if not configured | Severe SEO loss | `trailingSlash: true` plus a route-table resolver plus automated URL diffing |
| R3 | Elementor content does not convert cleanly into a block editor | High | High (effort, and layout/SEO regressions) | Import rendered HTML first; convert to blocks progressively |
| R4 | Rank Math per-page overrides (titles, canonicals, schema) lost | Medium | High | Export Rank Math meta per URL; diff before and after |
| R5 | `immigrationagentnearme.com` SEO equity is orphaned by the rebrand | Medium | Medium | Decision needed on that domain's future (see roadmap, open questions) |
| R6 | Schema drift between repo SQL and the live DB | High | Medium | Introspect the live DB and baseline migrations before any change |
| R7 | Unknown WordPress old-slug redirects (`_wp_old_slug`) lost | Medium | Medium | Export old slugs; at least 2 hardcoded links already point to slugs that no longer exist |

---

## 10. What I could not verify (needs access or confirmation)

1. **The live Supabase schema, RLS state, storage policies and row counts.** No database connection was available in this session. [DATABASE_AUDIT.md](DATABASE_AUDIT.md) is reconstructed from SQL in the repo plus code usage.
2. **Vercel project settings:** domains, environment scopes, preview protection, region.
3. **Google Search Console and Analytics data** (top landing pages, backlinks). Needed to prioritise SEO validation.
4. **Which WordPress forms post to `/api/wordpress-webhook`**, and whether Elementor forms on the live site already feed the CRM.
5. **How the live site resolves `/subclass-403-visa-australia/`**, where a post and a page share the same slug (see SEO plan §3.4).
