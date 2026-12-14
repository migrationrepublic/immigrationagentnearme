# modules/immigration-tools

**Owns:** The 14 public immigration tools: engines, reference data, SEO copy, lead capture.

**May depend on:** `notifications`, `settings` (and `crm` once tool leads feed the unified Leads module).

**Status:** Active — engines/data at module root, `visa-finder/`, `stay-longer/`, `data/`, `actions/tools.ts`.

Conventions: `actions/` = "use server" entry points (authorize → validate → call a service); `services/` = server-only logic and data access; `schemas/` = Zod; `client/` = browser-only helpers. No barrel `index.ts`. Boundaries are enforced by ESLint — see [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) §3–4.
