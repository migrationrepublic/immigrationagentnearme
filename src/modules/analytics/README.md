# modules/analytics

**Owns:** First-party events and reporting (tool usage, lead sources, content performance) and dashboard aggregates.

**May depend on:** `settings`. Other modules emit events into it.

**Status:** Phase 6+.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
