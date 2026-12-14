# modules/crm

**Owns:** Bookings & availability, Stripe payments, customers, invoices, website/tool/Meta leads, client documents, e-signatures. Powers /admin.

**May depend on:** `notifications`, `settings`.

**Status:** Active — `actions/`, `services/`, `client/`. Leads pipeline, activities, tasks, reports added in Phase 6.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
