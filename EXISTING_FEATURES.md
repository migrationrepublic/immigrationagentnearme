# EXISTING_FEATURES.md — Feature Inventory & Reuse Plan

> **Note (2026-11-24):** file paths in this report refer to the codebase layout *before* the Phase 1 `src/` restructure. See [docs/ARCHITECTURE.md §11](docs/ARCHITECTURE.md) for where each file moved.

**Audit date:** 2026-11-24 · Read-only · See [PROJECT_AUDIT.md](PROJECT_AUDIT.md) for security context.

Reuse verdicts:
- **Reuse:** keep, and move into the target module structure with minimal change.
- **Reuse + fix:** keep the logic, but known defects must be fixed (referenced).
- **Replace:** the target platform needs a different design.
- **New:** does not exist today.

---

## 1. Public website (immigrationagentnearme.com)

| Feature | Route / file | Data source | Rendering | Verdict for Migration Republic |
|---|---|---|---|---|
| Homepage | [app/page.tsx](app/page.tsx) | `data/parsed-content.json` → `home` | Static | **Replace.** MR needs its own hardcoded homepage. Reuse section components (Hero, Services, WhyChooseUs, FAQ, PartnerSection) as design references |
| City landing pages ×7 | [app/[city]/page.tsx](app/[city]/page.tsx) | `parsed-content.json` (adelaide, brisbane, canberra, gold-coast, melbourne, perth, sydney) | SSG via `generateStaticParams` | **Replace with CMS City Pages.** MR's live city URLs differ (`/migration-agent-sydney-2026/`, etc.). The template pattern (LocalBusiness + FAQ + Breadcrumb JSON-LD) is reusable |
| Blog index and post | [app/blog/page.tsx](app/blog/page.tsx), [app/blog/[slug]/page.tsx](app/blog/[slug]/page.tsx) | WordPress REST on a **Hostinger staging host** | ISR 1 h; 10 posts pre-built | **Replace.** MR posts live at the root (`/<slug>/`), not under `/blog/<slug>`. Content moves to Supabase CMS |
| Visa directory | [app/visas/page.tsx](app/visas/page.tsx) | [lib/visa-data.ts](lib/visa-data.ts) (static) | Static | **Replace** with CMS Visa Subclass listing |
| Pricing | [app/pricing/page.tsx](app/pricing/page.tsx) | `plans` table | ISR 1 h | **Reuse.** MR's equivalent URL is `/book-a-consultation/`; map it there |
| Navbar / Footer / FloatingCTA / Breadcrumbs / FAQ / CityLinks | [components/](components/) | Hardcoded links ([lib/links.ts](lib/links.ts)) | — | **Reuse + fix.** Links point at the external MR domain and need to become internal; [lib/links.ts](lib/links.ts) contains at least 2 slugs that no longer exist on the live site |
| JSON-LD helpers | [lib/schema.ts](lib/schema.ts) | — | — | **Reuse + fix.** Hardcoded Sydney geo coordinates for every city and hardcoded immigrationagentnearme.com URLs. Becomes the base of the Schema engine |
| robots.txt | [app/robots.ts](app/robots.ts) | — | — | **Replace.** Points to the immigrationagentnearme.com sitemap |
| sitemap.xml | [app/sitemap.ts](app/sitemap.ts) | cities + tools | — | **Replace.** Omits blog posts; `lastModified` is always "now" |
| Root error boundary | [app/error.tsx](app/error.tsx) | — | — | **Reuse** |

## 2. Immigration tools (14) — strongest reusable asset

All live under [app/tools/](app/tools/), share components in [components/tools/shared/](components/tools/shared/), and keep engines and data in [lib/tools/](lib/tools/). Per-tool SEO metadata comes from [lib/tools/seo-data.ts](lib/tools/seo-data.ts) via `layout.tsx`.

| Tool | Route | Engine / data |
|---|---|---|
| Tools hub | `/tools` | — |
| PR Points Calculator | `/tools/pr-calculator` | `pr-calculator-data.ts` |
| Eligibility Checker | `/tools/eligibility-checker` | `eligibility-data.ts` |
| Visa Quiz | `/tools/visa-quiz` | `visa-quiz-data.ts` |
| Visa Finder (hub) | `/tools/visa-finder` | `visa-finder/engine.ts`, `visas.ts`, `passports.ts`, `countries.ts` |
| Visit / Study / Work Visa Finder | `/tools/{visit,study,work}-visa-finder` | shared visa-finder engine |
| Join Family Visa Finder | `/tools/join-family-visa-finder` | `family-pr-visas.ts` |
| PR Pathway Explorer | `/tools/pr-pathway-explorer` | visa-finder engine |
| Stay Longer Planner | `/tools/stay-longer-planner` | `stay-longer/engine.ts` |
| Subclass 482 Checker | `/tools/subclass-482-checker` | inline (1,012-line page) |
| Business Sponsor Checker | `/tools/business-sponsor-checker` | inline (718 lines) |
| Sponsorship Cost Estimator | `/tools/sponsorship-cost-estimator` | `sponsorship-calculator-data.ts` |
| Applicant Cost Calculator | `/tools/applicant-cost-calculator` | inline (467 lines) |

- **Lead capture:** `components/tools/shared/lead-form.tsx` → `submitToolLead` → `tool_submissions` table, plus admin and client emails.
- **Verdict: Reuse + fix.** Move to `modules/immigration-tools`. Fix lead spam/abuse (PROJECT_AUDIT H-3). Unit-test the engines.
- **SEO overlap with the live MR site:** MR has `/immigration-tools-and-calculators/` (page) and posts `/australia-pr-points-calculator/` and `/visa-sponsorship-cost-estimator/`. URL mapping is needed (SEO plan §5).
- **Data freshness risk:** visa fees, points and occupation lists (`data/csol-occupations.ts`) are hardcoded. Moving them into CMS-managed tables is recommended later (Phase 6).

## 3. CRM / back-office (`/admin`)

All pages are client components. They are gated in the browser and call Server Actions. Navigation is defined in [app/admin/layout.tsx](app/admin/layout.tsx).

| Section | Route | Main actions / services | Capability | Verdict |
|---|---|---|---|---|
| Dashboard | `/admin` | `getDashboardStatsAction` | KPI cards (bookings, revenue, leads, tool usage) | **Reuse + fix.** Aggregates are computed in JS over full tables |
| Booking Leads | `/admin/bookings` | `admin.ts`, `booking.service.ts`, `invoice.ts` | List, filter, create admin booking, status change, reminder email, Google review request, Excel export, auto-invoice | **Reuse + fix.** Availability and payment consistency issues (audit H-1) |
| Availability | `/admin/availability` | `getAvailabilityForDateAction`, `bulkUpdateAvailabilityAction` | Per-plan slot blocking, bulk ranges | **Reuse + fix.** Delete-then-insert is not atomic |
| Customers | `/admin/customers`, `/[id]` | `customer.service.ts` | Zoho-style customers; auto-created from bookings | **Reuse + fix.** No unique email; becomes **Contacts** in the CRM |
| Invoices | `/admin/invoices`, `/[id]` | `invoice.service.ts`, `invoicePdf.service.ts`, `/api/invoices/[id]/pdf` | Create/edit, line items, catalog items, payments, email, PDF, Stripe-linked | **Reuse + fix.** Non-transactional writes |
| Website Leads | `/admin/website-leads` | `getWebsiteLeadsAction`, status/notes, bulk status | WordPress form + Meta Lead Ads leads, `channel` filter | **Reuse.** Becomes the seed of the **Leads** module |
| Tool Leads | `/admin/tool-leads` | `getToolLeadsAction` | Tool submissions with results JSON | **Reuse.** Merge into unified Leads |
| Document Templates | `/admin/document-templates` | `document.ts`, `pdf.service.ts` | Upload fillable PDF templates per visa subclass | **Reuse + fix (Critical C-1)** |
| PDF Field Mapper | `/admin/pdf-editor` | PDF.js (CDN) + pdf-lib | Map template fields to PDF form fields | **Reuse + fix (C-1, CDN/SRI)** |
| Client Documents | `/admin/documents` | `document.service.ts` | Review, approve or reject uploaded documents | **Reuse + fix (C-1)** |
| Signature Requests | `/admin/signature-requests` | `signature.service.ts`, `/sign/[token]` | Multi-signer ordering, field placement, reminders, completion emails, signed-PDF generation | **Reuse + fix (C-1, C-3)** |
| Settings | `/admin/settings` | `settings.service.ts` | Business info/branding, invoice defaults, catalog items | **Reuse.** Splits into CRM settings and CMS/site settings |

**Not present (from the brief's CRM module list):** Lead Pipeline / stages, Activities, Tasks, Appointments as a CRM entity (bookings partly cover this), Reports, Chatbot Leads, User Management (admins are inserted manually in SQL), audit log viewer. `AuditService` writes `audit_logs`, but there is no UI.

## 4. Payments (Stripe)

| Component | File | Notes |
|---|---|---|
| Checkout session | [app/actions/booking.ts](app/actions/booking.ts) `createCheckoutSession` | Price from `plans.price_aud` (cents, incl. GST). **Bypass mode creates paid bookings without Stripe** (audit H-1) |
| Success fallback | `handleSuccessfulPaymentAction` | Re-verifies with Stripe; idempotent invoice marking |
| Webhook | [app/api/stripe/webhook/route.ts](app/api/stripe/webhook/route.ts) | Signature verified ✅. Idempotency via `stripe_events` ✅. Handles `checkout.session.completed` |
| Invoice payments | `invoice.service.ts` `markInvoicePaidAndSend` | Links Stripe session → invoice |

**Verdict: Reuse + fix.** The brief says not to rebuild payments, and I agree. Fix fail-open bypass, slot reservation, and apply the unique index once existing conflicts are resolved.

## 5. Email (Resend)

- **Templates** ([emails/](emails/)): booking confirmation, admin alert, signature invitation/completed, invoice, shared `EmailShell`. Branding is read from `app_settings`.
- **Senders:** two modules, [lib/email.ts](lib/email.ts) (booking, admin alert, tool lead alert, tool result to client) and [lib/services/email.service.ts](lib/services/email.service.ts) (booking, admin, signature ×5, reminder, Google review, invoice).
- **Verdict: Reuse.** Consolidate into `modules/notifications` in Phase 1/6.

## 6. Integrations

| Integration | Entry point | Auth | Verdict |
|---|---|---|---|
| WordPress form webhook | `/api/wordpress-webhook` | Secret in query string | **Reuse + fix (H-5).** Needed until WordPress is retired; afterwards native Next.js forms replace it |
| Meta (Facebook/Instagram) Lead Ads | `/api/meta-leadgen-webhook` + `metaLead.service.ts` | HMAC, but skipped if secret unset | **Reuse + fix (H-5)** |
| Google Gemini chatbot | `/api/chat` + [components/ChatBot.tsx](components/ChatBot.tsx) | None | **Replace** (Phase 7). No knowledge base, retrieval, citations, history persistence, lead capture or handoff; no rate limit |
| Microsoft Clarity | `components/ClarityInit.tsx` | — | **Reuse,** but scope to public routes only |
| Vercel Analytics / Speed Insights | root layout | — | **Reuse** |
| WordPress content REST | `lib/wordpress.ts`, `wordpress.service.ts` | Public | **Replace.** Becomes a one-off export source in Phase 5 |

## 7. Supporting infrastructure

| Item | File | Verdict |
|---|---|---|
| Env validation (Zod) | [lib/env.ts](lib/env.ts) | **Reuse + fix** (remove hardcoded Teams fallback; add new vars) |
| User-friendly errors | [lib/errors.ts](lib/errors.ts), `error.service.ts` | **Reuse.** Make it mandatory everywhere |
| Audit logging | `audit.service.ts` → `audit_logs` | **Reuse + extend** for CMS revisions and admin actions |
| Storage helper | `storage.service.ts`, `lib/upload-client.ts` (signed direct upload) | **Reuse + fix (C-1)**. Basis of the CMS Media Library |
| Supabase clients | `lib/supabase.ts`, `lib/supabase-server.ts` | **Replace** with `lib/supabase/{server,browser,admin}.ts` using `getClaims()` |

## 8. Gap analysis vs. the brief

| Brief module | Exists? | Gap size |
|---|---|---|
| Public site: hardcoded Home/About/Contact | Partial (different brand) | Medium |
| Public site: dynamic CMS templates (Blog, Occupation, Visa, Appeal, Stories, Solutions, City) | No | **Large** |
| Custom CMS at `/seo-admin` | No | **Very large** (editor, media, revisions, scheduling, SEO fields, redirects, sitemaps, users) |
| SEO infrastructure (metadata engine, canonical, schema, redirects, sitemap, validation) | Minimal | **Large** |
| CRM at `/admin` | Yes (booking/finance/doc-centric) | Medium: needs Leads/Pipeline/Activities/Tasks/Reports/Users |
| Shared auth + RBAC + permissions + RLS | Single admin flag only | **Large** and foundational |
| AI chatbot with RAG, citations, CRM leads, handoff | Basic Gemini proxy | **Large** |
| Analytics / audit logs | Partial | Medium |
| Tests (e2e, integration, SEO, security) | None | **Large** |
