# modules/auth

**Owns:** Login/logout flows, roles & permissions administration, user management for CMS and CRM (one Supabase identity). Low-level helpers live in `src/lib/auth`.

**May depend on:** `settings`.

**Status:** Phase 1b. Today: `src/lib/auth` (`getVerifiedAdminId`, `requireAdmin`).

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
