# DATABASE_AUDIT.md — Supabase Database Audit

> **Note (2026-11-24):** file paths in this report refer to the codebase layout *before* the Phase 1 `src/` restructure. See [docs/ARCHITECTURE.md §11](docs/ARCHITECTURE.md) for where each file moved.

**Audit date:** 2026-11-24 · Read-only

> **Important limitation.** No connection to the live Supabase project was available during this audit. This report is reconstructed from (a) every SQL file in the repository and (b) how the application code actually queries the database. Before Phase 1 makes **any** schema change, the live database must be introspected (tables, columns, constraints, policies, functions, storage policies, row counts) and diffed against this report. That step is the first task in the roadmap.

---

## 1. Where the schema is defined today

| File | Location | In migrations? | Defines |
|---|---|---|---|
| `00000000000000_init.sql` | `supabase/migrations/` | ✅ | 12 core tables, enum, triggers, RLS, indexes, plan seed, 5 storage buckets + storage policies |
| `add_availability_plan_type.sql` | `supabase/migrations/` | ✅ (non-timestamped) | `availability.plan_id`, new unique key (date,time,plan_id) — includes **data backfill + DELETE** |
| `add_lead_channel.sql` | `supabase/migrations/` | ✅ (non-timestamped) | `website_leads.channel` |
| `add_signature_placements.sql` | `supabase/migrations/` | ✅ (non-timestamped) | `signature_requests.fields`, `signing_order`, `signing_message` |
| `add_signature_token.sql` | `supabase/migrations/` | ✅ (non-timestamped) | `signature_requests.token` NOT NULL + index (redundant with init) |
| `prevent_cross_type_double_booking.sql` | `supabase/migrations/` | ⚠️ **Documented as NOT APPLIED** | Partial unique index on `bookings(date,time)` |
| `invoices_schema.sql` | repo root | ❌ | `invoice_status` enum, `invoice_number_seq`, `next_invoice_number()`, 4 invoice tables, catalog seed, RLS |
| `customers_schema.sql` | repo root | ❌ | `customer_type` enum, `customers` |
| `app_settings_schema.sql` | repo root | ❌ | `app_settings` singleton, **redefines** `next_invoice_number()` |
| `tool_leads_schema.sql`, `website_leads_schema.sql`, `fix_database.sql`, `schema.sql` | repo root | ❌ | Older/duplicate definitions (superseded by init) — `schema.sql` contains **conflicting** plan prices/durations |

**Consequences**
- A fresh environment (e.g. a staging project) built from `supabase/migrations/` would be **missing invoices, customers and settings** — the app would fail.
- Migration files are not timestamp-prefixed, so the Supabase CLI cannot order or track them.
- Applying `invoices_schema.sql` *after* `app_settings_schema.sql` would silently revert `next_invoice_number()` to the prefixed version → duplicated `INV-INV-` prefixes.
- Several root files use `CREATE TYPE`/`CREATE POLICY` without `IF NOT EXISTS` guards → not re-runnable.

---

## 2. Inferred table inventory (public schema)

18 tables, 3 enums, 1 sequence, 2 functions. "Used by code" = number of `.from()` call sites.

| Table | Purpose | Key columns / relations | Used by code |
|---|---|---|---|
| `admins` | Admin allow-list | `id` PK → `auth.users(id)` CASCADE; `email`; `role` (default `'admin'`, **never read**) | 2 |
| `plans` | Consultation products | `slug` UNIQUE; `price_aud` INT (cents incl. GST); `duration_minutes`; `is_active` | 5 |
| `availability` | Blocked/booked slots | `(date,time,plan_id)` UNIQUE; `plan_id` → plans CASCADE NOT NULL; `is_booked` | 14 |
| `bookings` | Consultations | `plan_id` → plans SET NULL; `status booking_status`; `stripe_session_id` UNIQUE; name/email/phone denormalised | 25 |
| `stripe_events` | Webhook idempotency | `id` TEXT PK | 2 |
| `tool_submissions` | Tool leads | tool_name, user_*, `results JSONB` | 4 |
| `website_leads` | WP form + Meta leads | email NOT NULL; status TEXT; `channel`; `wordpress_form_id/lead_id` (reused for Meta ids) | 8 |
| `customers` | Zoho-style customers | `customer_type` enum; `display_name`; `booking_id` → bookings SET NULL; **no unique email** | 8 |
| `invoices` | Invoices | `invoice_number` UNIQUE; `booking_id` → bookings SET NULL; `status invoice_status`; money NUMERIC(12,2); **no customer FK** | 12 |
| `invoice_line_items` | Invoice rows | `invoice_id` → invoices CASCADE | 2 |
| `invoice_payments` | Payments | `invoice_id` → invoices CASCADE | 2 |
| `invoice_catalog_items` | Billable item catalog | name, default_rate | 5 |
| `app_settings` | Singleton business/branding/invoice settings | `id = 1` CHECK | 2 |
| `document_templates` | Fillable PDF templates | visa_subclass, file_path | 7 |
| `document_fields` | Template field definitions | `template_id` → templates CASCADE | 8 |
| `documents` | Client documents | `client_id`/`verified_by` → `auth.users` SET NULL; `template_id`; status TEXT; `field_values JSONB` | 15 |
| `signature_requests` | E-signature requests | `document_id` → documents CASCADE; `token` UNIQUE; `fields JSONB`; `signing_order`; status TEXT | 16 |
| `audit_logs` | Audit trail | `user_id` → auth.users; `entity_id UUID NOT NULL`; `details JSONB` | 2 |

**Enums:** `booking_status (pending, confirmed, cancelled)`, `invoice_status (draft, sent, paid, overdue, cancelled)`, `customer_type (business, individual)`.
**Sequence/functions:** `invoice_number_seq`, `next_invoice_number()` (two conflicting definitions), `update_updated_at_column()`.
**Extensions:** `uuid-ossp` (could use built-in `gen_random_uuid()`). `pgcrypto` is implicitly required by `add_signature_token.sql` (`gen_random_bytes`).

### Storage buckets (all private)
`templates`, `documents`, `signed`, `signatures`, `temporary`. Policies: clients may read/insert their own folder in `documents`; admins have full access to all five. **In practice the app uses the service role for all storage operations**, so these policies are not the effective control (see PROJECT_AUDIT C-1).

---

## 3. Row Level Security review

| Table | RLS on | Policies | Assessment |
|---|---|---|---|
| admins | ✅ | SELECT own row | OK |
| plans | ✅ | public SELECT active; admin ALL | OK |
| availability | ✅ | **public SELECT all**; admin ALL | Acceptable (slot visibility), exposes plan_id/date/time only |
| bookings | ✅ | admin ALL | OK |
| stripe_events | ✅ | admin SELECT | OK |
| tool_submissions | ✅ | admin ALL; **public INSERT `WITH CHECK (true)`** | ⚠️ Unnecessary — enables direct spam inserts with the public anon key |
| website_leads | ✅ | admin ALL; **public INSERT `WITH CHECK (true)`** | ⚠️ Same |
| document_templates / document_fields | ✅ | admin ALL; authenticated SELECT active | OK |
| documents | ✅ | admin ALL; client own SELECT/INSERT/UPDATE | Client UPDATE lets a client change `status`/`verified_by` on own docs — verify intent |
| signature_requests | ✅ | admin ALL; signer SELECT by JWT email | OK |
| audit_logs | ✅ | admin SELECT | No INSERT policy (service role writes) — OK |
| customers, invoices, invoice_* , app_settings | ✅ (per root files) | admin ALL | **Unverified** — depends on whether root files were run |

**General RLS observations**
- Only one role concept exists (`admins` membership). No CMS/CRM separation, no editor/author/viewer roles.
- Policies call `auth.uid()` per-row; wrapping as `(select auth.uid())` is the Supabase-recommended form for performance.
- Because nearly all reads/writes use the **service-role client**, RLS is currently a *secondary* safeguard. The target design should make RLS the primary guard for any query that runs with a user session, and confine service-role use to webhooks/system jobs.

---

## 4. Indexes

Present (init): bookings(plan_id), (date,time), (status); availability(date), (date,plan_id); tool_submissions(tool_name); website_leads(email), (status), (created_at), (channel); document_* and signature_* foreign keys/status; audit_logs(user_id), (action), (entity_type, entity_id), (created_at); invoices(booking_id), (status), (bill_to_email); line items/payments(invoice_id); customers(email), (display_name).

Missing / recommended:
- `bookings (date,time) WHERE status <> 'cancelled'` UNIQUE — **written but not applied** (needs existing conflicts resolved first; no booking data to be altered without approval).
- `customers (lower(email))` UNIQUE (after de-duplication review) — prevents duplicate auto-created customers.
- `bookings(created_at)`, `tool_submissions(created_at)`, `invoices(created_at)` — all admin lists sort by these.
- `bookings(email)`, `customers.booking_id` FK index.
- `signature_requests.token` has both a UNIQUE constraint and a redundant extra index.

---

## 5. Data integrity issues

1. **Non-transactional multi-step writes** (application side): availability delete-then-insert; invoice header-then-lines; payment-then-balance; booking + availability + invoice on status change. Should become Postgres functions (RPC) executed atomically.
2. **No customer ↔ invoice/booking FK**: invoices and bookings denormalise name/email; `customers.booking_id` points only to the *first* booking.
3. **Free-text status columns** (`website_leads.status`, `documents.status`, `signature_requests.status`) have no CHECK constraints.
4. **`documents.client_id → auth.users`**: clients do not have auth accounts in the current flows (signers are token-based). Verify what this column actually holds in production.
5. **`updated_at` triggers** exist only for website_leads, document_*, signature_requests — not for invoices, customers, app_settings (app sets it manually, inconsistently).
6. **Meta lead ids stored in `wordpress_*` columns** — naming debt; the future unified Leads model should have `source`, `source_ref`, `form_ref`.
7. **Monetary types differ**: `plans.price_aud` INT cents vs `invoices.*` NUMERIC dollars — conversion at boundaries (`/100`) must be preserved.
8. **Business/banking details are seeded as column defaults** in `app_settings` / `invoices.notes` — fine functionally, but they should not be duplicated into new migrations or seeds.

---

## 6. What does NOT exist (needed by the brief)

| Domain | Required (summary) |
|---|---|
| Auth & permissions | `profiles`, `roles`, `permissions`, `role_permissions`, `user_roles` (CMS vs CRM scopes), helper functions `has_permission()` usable inside RLS |
| CMS | `content_items` (typed: post, page, occupation, visa_subclass, appeal, success_story, visa_solution, city), `content_revisions`, `categories`, `tags`, join tables, `authors`, `media_assets`, publishing schedule fields, `cms_settings` |
| SEO | per-content SEO fields (title, description, canonical, robots, OG, schema JSON), `routes` (path → content, the single URL source of truth), `redirects`, `old_slugs`, sitemap config, SEO validation results |
| CRM extensions | unified `leads`, `contacts` (evolve from `customers`), `pipelines`/`stages`, `activities`, `tasks`, `appointments` (evolve from bookings), chatbot lead link |
| AI assistant | `kb_documents`, `kb_chunks` with `vector` embeddings (pgvector), `chat_conversations`, `chat_messages`, `chat_handoffs`, citations |
| Analytics | event tables or aggregate views for tools/leads/content performance |
| Migration | `migration_url_inventory` (source URL, status code, title/meta/canonical snapshot, target, validation status) |

---

## 7. Recommended database strategy (for approval in Phase 1)

1. **Baseline first, change second.** Introspect live DB → generate a single timestamped *baseline* migration that matches production exactly (`supabase db pull` or equivalent), commit it, and retire the loose root SQL files into `supabase/legacy/` (kept for history, not executed).
2. **Never move or rename existing CRM tables in place.** New modules are additive. Any evolution (e.g. `customers` → `contacts`) uses views or expand/contract migrations, approved individually.
3. **Logical separation via Postgres schemas** for new domains: `cms`, `seo`, `crm` (new CRM tables), `ai`, `analytics`, `audit`, `app_auth` (roles/permissions). Existing tables remain in `public` until an approved migration plan moves them. *Alternative:* table prefixes in `public` (simpler PostgREST exposure). Recommendation: **separate schemas**, accessed server-side; only schemas that need client access are exposed via the Data API.
4. **Separate staging project** with the same migrations; production changes only through reviewed migrations, never the SQL editor.
5. **RLS as primary control** for session-scoped queries, with `has_permission(perm text)` SECURITY DEFINER helpers; service role reserved for webhooks, imports and cron.
6. **Atomic RPCs** for booking/availability/invoice/payment transitions.
7. **pgvector** extension for the AI knowledge base (Phase 7).

---

## 8. Environment variables (names only — values not recorded)

Defined in `.env.local` and validated in [lib/env.ts](lib/env.ts):

| Variable | Scope | Used for |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | public | Absolute URLs (falls back to immigrationagentnearme.com) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Supabase clients |
| `SUPABASE_SERVICE_ROLE_KEY` | server | Service-role client |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | server/public | Payments (publishable key not in Zod schema) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_EMAIL` | server | Email |
| `MICROSOFT_MEET_LINK` | server | Consultation meeting link |
| `GEMINI_API_KEY` | server | Chatbot |
| `WORDPRESS_WEBHOOK_SECRET` | server | WP form webhook |
| `META_VERIFY_TOKEN`, `META_PAGE_ACCESS_TOKEN`, `META_APP_SECRET` | server (optional) | Meta Lead Ads (not present in `.env.local`) |
| `NEXT_PUBLIC_CLARITY_PROJECT_ID` | public | Clarity (not in Zod schema) |

✅ `.env.local` is git-ignored and absent from git history.
