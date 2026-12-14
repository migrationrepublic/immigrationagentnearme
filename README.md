# Migration Republic Platform

One Next.js application containing the public website (migrationrepublic.com.au), the CMS (`/seo-admin`), the CRM (`/admin`), the immigration tools and the AI assistant. It is backed by Supabase and deployed on Vercel.

**Start here:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). It covers the folder structure, module boundaries, the SEO and rendering strategy for 2,000+ pages, the data model and security.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Local development server |
| `pnpm build` | Production build (on Windows, run from the `C:\` path with an uppercase drive letter) |
| `pnpm test` | Unit, integration and security tests (Vitest, no real services touched) |
| `pnpm lint` | ESLint, including the architecture boundary rules |

## Layout at a glance

```
src/app/         routing only — (website), admin, sign, api
src/components/  UI only — website, tools, chatbot, shared, ui
src/modules/     business logic — crm, cms, seo, immigration-tools, notifications, settings, …
src/lib/         infrastructure — supabase clients, auth, errors, audit
src/config/      validated environment variables, links
supabase/        migrations (timestamped) and legacy SQL
tests/           security and integration tests
docs/            architecture and decisions
```

## Project documents

- [PROJECT_AUDIT.md](PROJECT_AUDIT.md), [EXISTING_FEATURES.md](EXISTING_FEATURES.md), [DATABASE_AUDIT.md](DATABASE_AUDIT.md), [SEO_MIGRATION_PLAN.md](SEO_MIGRATION_PLAN.md), [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md): the Phase 0 audit. Its file paths refer to the layout before the `src/` restructure; see ARCHITECTURE.md §11 for the old → new mapping.
